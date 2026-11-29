<script lang="ts">
  import {
    Camera,
    Paperclip,
    Square,
    ArrowUp,
    LockKeyhole,
    Info,
  } from 'lucide-svelte';
  import ModelPicker from './ModelPicker.svelte';
  import Tooltip from '../common/Tooltip.svelte';
  import ImagePreviewModal from '../common/ImagePreviewModal.svelte';
  import TranscriptionPreviewModal from '../common/TranscriptionPreviewModal.svelte';
  import FileChip from './FileChip.svelte';
  import ImageChip from './ImageChip.svelte';
  import LoadingImageChip from './LoadingImageChip.svelte';
  import DropZone from './DropZone.svelte';
  import ChatErrorBanner from './ChatErrorBanner.svelte';
  import TokenIndicator from './TokenIndicator.svelte';
  import ThinkingToggle from './ThinkingToggle.svelte';
  import RecordButton from './RecordButton.svelte';
  import { unattachedRecordings } from '#lib/voiceRecording.js';
  import WebSearchToggle from './WebSearchToggle.svelte';
  import {
    webAccessAllowedInNewChats,
    webSearchAvailable,
  } from '#lib/webSearch.js';
  import { chatStore } from '#lib/chatStore.js';
  import type { AttachedFile, AttachedImage, Message } from '#lib/chatStore.js';
  import { countWords } from '#lib/chatStore.js';
  import {
    ANONYMOUS_MAX_CHARACTERS,
    modelConfig,
    type ModelInfo,
  } from '#lib/models.js';
  import { isLimitedMode, openKeySettings } from '#lib/authStore.js';
  import {
    models as modelsStore,
    modelsLoaded,
    modelsLoading,
    promptCacheSalt,
  } from '#lib/clientStore.js';
  import type { PrivatemodeClient } from '#lib/clientStore.js';
  import {
    DEFAULT_TRANSCRIPTION_MODEL_ID,
    getAvailableTranscriptionModels,
    transcriptionModel,
  } from '#lib/transcriptionStore.js';
  import {
    SUPPORTED_IMAGE_TYPES,
    fileInputAccept,
    classifyFiles,
    extractDocumentText,
    readImageAsAttached,
    transcribeAudio,
  } from '#lib/uploads.js';
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import { showToast } from '#lib/toastStore.js';
  import { locale, t } from '#lib/i18n.js';

  export let privatemodeAIClient: PrivatemodeClient | null;
  export let currentChatId: string | null;
  export let onChatCreated: (chatId: string) => void = () => {};
  export let draftMessage: Message | null = null;
  export let message = '';
  export let anonymousCharacterCount: number;
  export let anonymousConversationExhausted: boolean;

  const EXTENDED_THINKING_KEY = 'privatemode_extended_thinking';
  const THINKING_ENABLED_KEY = 'privatemode_thinking_enabled';
  const THINKING_ENABLED_KEY_PREFIX = 'privatemode_thinking_enabled_';

  let textarea: HTMLTextAreaElement;
  let selectedModel = '';
  let extendedThinking = false;
  let thinkingEnabled = true;
  let thinkingEnabledByModel: Record<string, boolean> = {};
  let isGenerating = false;
  let abortController: AbortController | null = null;
  let fileInput: HTMLInputElement;
  let imageInput: HTMLInputElement;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const canRecordVoice =
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function';
  let isRecording = false;
  let isUploadingDocuments = false;
  let audioUploads = 0;
  let attachedFiles: AttachedFile[] = [];
  let attachedImages: AttachedImage[] = [];
  let previewImage: AttachedImage | null = null;
  let previewTranscription: AttachedFile | null = null;
  let loadingImageCount = 0;
  let mounted = false;

  onMount(() => {
    mounted = true;
    const handleBeforeUnload = () => {
      abortController?.abort();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    const savedThinking = localStorage.getItem(EXTENDED_THINKING_KEY);
    if (savedThinking) {
      extendedThinking = savedThinking === 'true';
    }
    const savedThinkingEnabled = localStorage.getItem(THINKING_ENABLED_KEY);
    if (savedThinkingEnabled) {
      thinkingEnabled = savedThinkingEnabled === 'true';
    }
    requestAnimationFrame(autoResize);

    return () => {
      mounted = false;
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  });

  $: if (draftMessage) {
    if (draftMessage.role === 'user') {
      message = draftMessage.content;
      attachedFiles = draftMessage.attachedFiles
        ? [...draftMessage.attachedFiles]
        : [];
      attachedImages = draftMessage.attachedImages
        ? [...draftMessage.attachedImages]
        : [];
      requestAnimationFrame(() => autoResize());
    }
    draftMessage = null;
  }

  $: currentChat = currentChatId
    ? $chatStore.find((c) => c.id === currentChatId)
    : null;
  $: activeModel = currentChat?.modelId ?? selectedModel;
  $: webAccessAlwaysAllowed = currentChat
    ? currentChat.alwaysAllowWebAccess === true
    : $webAccessAllowedInNewChats;
  $: chatHasError = currentChat?.hasError ?? false;
  $: chatModelUnavailable =
    $modelsLoaded &&
    !!currentChat?.modelId &&
    !$modelsStore.some((m) => m.id === currentChat!.modelId);
  $: chatDisabled = chatHasError || chatModelUnavailable;
  $: lastNonErrorMessage = currentChat?.messages
    ? [...currentChat.messages].reverse().find((m) => !m.isError)
    : undefined;
  $: wordCount = currentChat?.wordCount || 0;
  $: maxWords = activeModel
    ? modelConfig[activeModel]?.maxWords || 60000
    : 60000;
  $: messageWordCount = countWords(message);
  $: attachedFilesWordCount = attachedFiles.reduce(
    (total, file) => total + countWords(file.content),
    0,
  );
  $: totalWordCount = wordCount + messageWordCount + attachedFilesWordCount;
  $: wouldExceedLimit = totalWordCount > maxWords;
  $: hasMessageText = message.trim().length > 0;
  $: hasAttachments = attachedFiles.length > 0 || attachedImages.length > 0;
  $: anonymousHistoryBlocked =
    currentChat?.messages.some(
      (msg) =>
        msg.role === 'system' ||
        msg.attachedFiles?.length ||
        msg.attachedImages?.length,
    ) ?? false;
  $: anonymousBlocked =
    $isLimitedMode &&
    (anonymousCharacterCount > ANONYMOUS_MAX_CHARACTERS ||
      anonymousConversationExhausted ||
      hasAttachments ||
      anonymousHistoryBlocked);
  $: answerRunning = isGenerating || currentChat?.isStreaming === true;
  $: canSend =
    (hasMessageText || hasAttachments) &&
    !!activeModel &&
    !answerRunning &&
    !wouldExceedLimit &&
    !anonymousBlocked &&
    !chatDisabled &&
    !isUploading &&
    !isRecording &&
    !!privatemodeAIClient;
  $: supportsFileUploads = activeModel
    ? (modelConfig[activeModel]?.supportsFileUploads ?? false)
    : true;
  $: supportsVision = activeModel
    ? (modelConfig[activeModel]?.supportsVision ?? false)
    : false;
  $: if (!supportsVision) attachedImages = [];
  $: thinkingMode = activeModel
    ? modelConfig[activeModel]?.thinkingMode
    : undefined;
  $: supportsExtendedThinking = thinkingMode === 'extended';
  $: supportsThinkingToggle = thinkingMode === 'toggle';
  $: if (
    mounted &&
    activeModel &&
    supportsThinkingToggle &&
    thinkingEnabledByModel[activeModel] === undefined
  ) {
    const savedModelThinkingEnabled = localStorage.getItem(
      `${THINKING_ENABLED_KEY_PREFIX}${activeModel}`,
    );
    thinkingEnabledByModel = {
      ...thinkingEnabledByModel,
      [activeModel]:
        savedModelThinkingEnabled === null
          ? true
          : savedModelThinkingEnabled === 'true',
    };
  }
  $: activeThinkingEnabled = activeModel
    ? (thinkingEnabledByModel[activeModel] ?? true)
    : thinkingEnabled;
  $: thinkingButtonActive = supportsExtendedThinking
    ? extendedThinking
    : supportsThinkingToggle
      ? activeThinkingEnabled
      : false;
  $: isUploadingAudio = audioUploads > 0;
  $: isUploading = isUploadingDocuments || isUploadingAudio;
  $: availableTranscriptionModels =
    getAvailableTranscriptionModels($modelsStore);
  $: selectedTranscriptionModel =
    availableTranscriptionModels.find((m) => m.id === $transcriptionModel)
      ?.id ??
    availableTranscriptionModels.find(
      (m) => m.id === DEFAULT_TRANSCRIPTION_MODEL_ID,
    )?.id ??
    availableTranscriptionModels[0]?.id ??
    null;
  $: attachButtonTitle = $isLimitedMode
    ? $t('chat.signInUploads')
    : isUploadingDocuments
      ? $t('chat.uploadingDocuments')
      : isUploadingAudio
        ? $t('chat.uploadingAudio')
        : answerRunning
          ? $t('chat.cannotAttachFilesGenerating')
          : !supportsFileUploads && !supportsVision
            ? $t('chat.noFileUploadSupport')
            : $t('chat.attachFiles');
  $: imageButtonTitle = $isLimitedMode
    ? $t('chat.signInUploads')
    : isUploading
      ? $t('chat.uploading')
      : answerRunning
        ? $t('chat.cannotTakePhotosGenerating')
        : !supportsVision
          ? $t('chat.noImageSupport')
          : $t('chat.takePhoto');
  $: audioButtonTitle = $isLimitedMode
    ? $t('chat.signInUploads')
    : isUploadingAudio
      ? $t('chat.uploadingAudio')
      : answerRunning
        ? $t('chat.cannotRecordGenerating')
        : !supportsFileUploads
          ? $t('chat.noFileUploadSupport')
          : !selectedTranscriptionModel
            ? $modelsLoaded
              ? $t('chat.noTranscriptionModel')
              : $t('chat.transcriptionModelsLoading')
            : $t('chat.recordVoice');
  $: fileAccept = fileInputAccept(supportsFileUploads, supportsVision);

  function autoResize() {
    if (textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = textarea.scrollHeight - 10 + 'px';
    }
  }

  async function sendMessage() {
    if (!canSend || !activeModel || !privatemodeAIClient) return;

    let chatId = currentChatId;
    if (!chatId) {
      chatId = chatStore.createChat();
      onChatCreated(chatId);
    }

    const userMessage = message.trim();
    const filesToSend = [...attachedFiles];
    const imagesToSend = [...attachedImages];
    message = '';
    attachedFiles = [];
    attachedImages = [];

    if (textarea) {
      textarea.style.height = 'auto';
      textarea.focus();
    }

    const activeModelConfig = modelConfig[activeModel];
    const thinkingToggleParam = activeModelConfig?.thinkingToggleParam;
    const shouldSendThinkingToggle =
      supportsThinkingToggle &&
      thinkingToggleParam &&
      (activeModelConfig?.thinkingToggleAlwaysSend || !activeThinkingEnabled);

    isGenerating = true;
    abortController = new AbortController();

    try {
      await chatStore.send({
        client: privatemodeAIClient,
        chatId,
        modelId: activeModel,
        userMessage,
        attachedFiles: filesToSend.length > 0 ? filesToSend : undefined,
        attachedImages: imagesToSend.length > 0 ? imagesToSend : undefined,
        systemPrompt: activeModelConfig?.systemPrompt[$locale],
        reasoningEffort: supportsExtendedThinking
          ? extendedThinking
            ? activeModelConfig?.reasoningEffort?.extended
            : activeModelConfig?.reasoningEffort?.normal
          : undefined,
        thinkingToggle:
          shouldSendThinkingToggle && thinkingToggleParam
            ? { paramName: thinkingToggleParam, enabled: activeThinkingEnabled }
            : undefined,
        promptCacheSalt: $promptCacheSalt ?? undefined,
        signal: abortController.signal,
      });
    } catch (error) {
      if (
        abortController.signal.aborted ||
        (error instanceof Error && error.name === 'AbortError')
      ) {
        console.log('Generation cancelled by user');
      } else {
        console.error('Error generating response:', error);
      }
    } finally {
      isGenerating = false;
      abortController = null;
      setTimeout(() => textarea?.focus(), 0);
    }
  }

  function toggleWebAccess() {
    let chatId = currentChatId;
    if (!chatId) {
      chatId = chatStore.createChat();
      onChatCreated(chatId);
    }
    chatStore.setAlwaysAllowWebAccess(chatId, !webAccessAlwaysAllowed);
  }

  function stopGeneration() {
    if (abortController) {
      abortController.abort();
    }
    if (currentChatId) chatStore.stop(currentChatId);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  }

  function showErrorToast(message: string, error?: unknown) {
    const isAuthError =
      error instanceof Error && (error as { status?: number }).status === 401;
    showToast(isAuthError ? `${message} ${$t('error.authSuffix')}` : message, {
      type: 'error',
      link: isAuthError
        ? { href: resolve('/settings'), label: $t('error.updateApiKey') }
        : undefined,
    });
  }

  function takePhoto() {
    if (supportsVision) {
      imageInput?.click();
      return;
    }
    const visionModels = $modelsStore
      .map((model) => modelConfig[model.id])
      .filter((config): config is ModelInfo => config?.supportsVision === true)
      .map((config) => config.displayName);
    showToast(
      activeModel && visionModels.length > 0
        ? $t('chat.photoNeedsVision', {
            model: modelConfig[activeModel]?.displayName ?? activeModel,
            models: visionModels.join(', '),
          })
        : $t('chat.noImageSupport'),
    );
  }

  function showRecordingError(error: unknown) {
    const name = error instanceof DOMException ? error.name : '';
    showErrorToast(
      name === 'NotAllowedError'
        ? $t('error.microphoneNotGranted')
        : name === 'NotFoundError'
          ? $t('error.microphoneMissing')
          : $t('error.recordVoice', {
              error:
                error instanceof Error ? error.message : $t('error.unknown'),
            }),
    );
  }

  function readImageFile(file: globalThis.File, fallbackName?: string) {
    if ($isLimitedMode) return;
    loadingImageCount++;
    readImageAsAttached(file, fallbackName)
      .then((image) => {
        attachedImages = [...attachedImages, image];
      })
      .catch(() => {
        console.error('Failed to read image:', file.name);
        showErrorToast(
          $t('error.readImage', {
            name: file.name || $t('error.pastedImage'),
          }),
        );
      })
      .finally(() => {
        loadingImageCount--;
      });
  }

  async function transcribeRecording(file: globalThis.File) {
    const transcribed = (await uploadAudioFiles([file])) && mounted;
    unattachedRecordings.update((files) => {
      const others = files.filter((failed) => failed !== file);
      return transcribed ? others : [...others, file];
    });
  }

  async function uploadAudioFiles(files: globalThis.File[]): Promise<boolean> {
    if ($isLimitedMode || files.length === 0) return false;
    const client = privatemodeAIClient;
    if (!client) {
      showErrorToast($t('error.connecting'));
      return false;
    }
    const model = selectedTranscriptionModel;
    if (!model) {
      showErrorToast(
        $modelsLoading
          ? $t('error.transcriptionLoading')
          : $t('error.noTranscriptionModel'),
      );
      return false;
    }
    audioUploads++;
    try {
      for (const f of files) {
        const attached = await transcribeAudio(client, f, model);
        attachedFiles = [...attachedFiles, attached];
      }
      return true;
    } catch (error) {
      console.error('Error uploading audio:', error);
      showErrorToast(
        $t('error.uploadAudio', {
          error: error instanceof Error ? error.message : $t('error.unknown'),
        }),
        error,
      );
      return false;
    } finally {
      audioUploads--;
    }
  }

  async function uploadDocumentFiles(files: globalThis.File[]) {
    if ($isLimitedMode || files.length === 0) return;
    const client = privatemodeAIClient;
    if (!client) {
      showErrorToast($t('error.connecting'));
      return;
    }
    isUploadingDocuments = true;
    try {
      for (const f of files) {
        const attached = await extractDocumentText(client, f);
        attachedFiles = [...attachedFiles, attached];
      }
    } catch (error) {
      console.error('Error uploading file:', error);
      showErrorToast(
        $t('error.uploadFile', {
          error: error instanceof Error ? error.message : $t('error.unknown'),
        }),
        error,
      );
    } finally {
      isUploadingDocuments = false;
    }
  }

  async function handlePaste(event: ClipboardEvent) {
    if (answerRunning || isUploading) return;
    const items = event.clipboardData?.items;
    if (!items) return;
    const files: globalThis.File[] = [];
    for (const item of items) {
      if (item.kind !== 'file') continue;
      const file = item.getAsFile();
      if (file) files.push(file);
    }
    if (files.length === 0) return;
    event.preventDefault();
    await addAttachments(files);
  }

  async function handleFileSelect(event: Event) {
    const target = event.target as HTMLInputElement;
    const files = target.files;
    if (!files || files.length === 0) return;
    try {
      await addAttachments(Array.from(files));
    } finally {
      target.value = '';
    }
  }

  function removeFile(index: number) {
    attachedFiles = attachedFiles.filter((_, i) => i !== index);
  }

  function removeImage(index: number) {
    attachedImages = attachedImages.filter((_, i) => i !== index);
  }

  function toggleThinking() {
    if (supportsExtendedThinking) {
      extendedThinking = !extendedThinking;
      localStorage.setItem(EXTENDED_THINKING_KEY, String(extendedThinking));
      return;
    }

    if (supportsThinkingToggle) {
      const nextThinkingEnabled = !activeThinkingEnabled;
      if (activeModel) {
        thinkingEnabledByModel = {
          ...thinkingEnabledByModel,
          [activeModel]: nextThinkingEnabled,
        };
        localStorage.setItem(
          `${THINKING_ENABLED_KEY_PREFIX}${activeModel}`,
          String(nextThinkingEnabled),
        );
        return;
      }
      thinkingEnabled = nextThinkingEnabled;
      localStorage.setItem(THINKING_ENABLED_KEY, String(nextThinkingEnabled));
    }
  }

  async function addAttachments(files: globalThis.File[]) {
    if (answerRunning || isUploading) return;
    if (files.length === 0) return;
    if ($isLimitedMode) {
      showToast($t('chat.signInUploads'));
      return;
    }

    const { images, audio, documents, unsupportedImages } = classifyFiles(
      files,
      supportsVision,
    );

    if (unsupportedImages.length > 0) {
      showErrorToast($t('error.unsupportedImages'));
    }

    for (const f of images) readImageFile(f);

    if (supportsFileUploads) {
      await uploadAudioFiles(audio);
      await uploadDocumentFiles(documents);
    }
  }
</script>

<DropZone
  enabled={(supportsFileUploads || supportsVision) &&
    !answerRunning &&
    !isUploading}
  onDrop={addAttachments}
/>

{#if chatDisabled}
  <div
    class="chat-input-wrapper"
    data-models-loaded={$modelsLoaded}
    role="region"
    aria-label={$t('chat.messageInput')}
  >
    <ChatErrorBanner
      {chatModelUnavailable}
      unavailableModelId={currentChat?.modelId}
      {currentChatId}
      {lastNonErrorMessage}
      {onChatCreated}
      onDraftMessage={(msg) => (draftMessage = msg)}
    />
  </div>
{:else}
  <div
    class="chat-input-wrapper"
    data-models-loaded={$modelsLoaded}
    role="region"
    aria-label={$t('chat.messageInput')}
  >
    {#if attachedFiles.length > 0 || attachedImages.length > 0 || loadingImageCount > 0}
      <div class="attached-files">
        {#each Array.from({ length: loadingImageCount }, (_, i) => i) as i (i)}
          <LoadingImageChip />
        {/each}
        {#each attachedImages as image, index (image)}
          <ImageChip
            {image}
            onPreview={(img) => (previewImage = img)}
            onRemove={() => removeImage(index)}
          />
        {/each}
        {#each attachedFiles as file, index (file)}
          <FileChip
            {file}
            onPreview={(f) => (previewTranscription = f)}
            onRemove={() => removeFile(index)}
          />
        {/each}
      </div>
    {/if}
    {#if !$isLimitedMode}
      {#each $unattachedRecordings as file (file)}
        <div
          class="failed-recording"
          role="alert"
        >
          <span>{$t('chat.recordingFailed', { name: file.name })}</span>
          <button
            type="button"
            disabled={isUploadingAudio || answerRunning}
            onclick={() => transcribeRecording(file)}
            >{$t('chat.retryTranscription')}</button
          >
          <button
            type="button"
            disabled={isUploadingAudio}
            onclick={() =>
              unattachedRecordings.update((files) =>
                files.filter((failed) => failed !== file),
              )}>{$t('chat.discardRecording')}</button
          >
        </div>
      {/each}
    {/if}
    <textarea
      bind:this={textarea}
      bind:value={message}
      oninput={autoResize}
      onkeydown={handleKeyDown}
      onpaste={handlePaste}
      placeholder={$t('chat.typeMessage')}
      aria-label={$t('chat.typeMessageLabel')}
      class="chat-input"
      rows="1"
      disabled={answerRunning}
      aria-describedby={anonymousBlocked ? 'anonymous-limits' : undefined}
    ></textarea>
    <div class="button-row">
      <!--
      In theory, Unstructured should also support images [1], but I
      haven't been able to get it working reliably.
      [1]: https://docs.unstructured.io/ui/supported-file-types
      -->
      <input
        type="file"
        multiple
        accept={fileAccept}
        bind:this={fileInput}
        onchange={handleFileSelect}
        style="display: none;"
      />
      {#if coarsePointer}
        <input
          type="file"
          accept={SUPPORTED_IMAGE_TYPES.join(',')}
          capture="environment"
          bind:this={imageInput}
          onchange={handleFileSelect}
          style="display: none;"
        />
      {/if}
      <div class="left-buttons">
        {#if $isLimitedMode}
          <Tooltip text={$t('chat.signInUploads')}>
            <button
              class="attach-button guest-attach"
              type="button"
              onclick={openKeySettings}
              disabled={answerRunning}
              aria-label={$t('chat.signInUploads')}
            >
              <Paperclip size={18} />
              <span class="attach-label">{$t('chat.attachFiles')}</span>
              <LockKeyhole size={12} />
            </button>
          </Tooltip>
        {:else}
          <Tooltip text={attachButtonTitle}>
            <button
              class="attach-button"
              type="button"
              disabled={answerRunning ||
                isUploading ||
                isRecording ||
                !(supportsFileUploads || supportsVision)}
              onclick={() => fileInput?.click()}
            >
              <Paperclip size={18} />
              <span class="attach-label"
                >{isUploading
                  ? $t('chat.uploading')
                  : $t('chat.attachFiles')}</span
              >
            </button>
          </Tooltip>
          {#if canRecordVoice}
            <RecordButton
              tooltip={audioButtonTitle}
              disabled={answerRunning ||
                isUploadingAudio ||
                !supportsFileUploads ||
                !selectedTranscriptionModel}
              onRecordingChange={(active) => (isRecording = active)}
              onRecorded={transcribeRecording}
              onError={showRecordingError}
            />
          {/if}
          {#if coarsePointer}
            <Tooltip text={imageButtonTitle}>
              <button
                class="attach-button"
                type="button"
                disabled={answerRunning || isUploading || isRecording}
                onclick={takePhoto}
              >
                <Camera size={18} />
                <span class="attach-label">{$t('chat.takePhoto')}</span>
              </button>
            </Tooltip>
          {/if}
        {/if}
        {#if supportsExtendedThinking || supportsThinkingToggle}
          <ThinkingToggle
            active={thinkingButtonActive}
            disabled={answerRunning}
            onToggle={toggleThinking}
          />
        {/if}
        {#if $webSearchAvailable}
          <WebSearchToggle
            allowed={webAccessAlwaysAllowed}
            onToggle={toggleWebAccess}
          />
        {/if}
      </div>
      <div class="right-buttons">
        <div class="model-controls">
          <TokenIndicator
            {totalWordCount}
            {maxWords}
          />
          <ModelPicker
            {privatemodeAIClient}
            bind:selectedModel
            disabled={!!currentChat?.modelId}
            lockedModel={currentChat?.modelId}
          />
        </div>
        {#if answerRunning}
          <Tooltip text={$t('chat.stopGenerating')}>
            <button
              class="send-button stop"
              type="button"
              aria-label={$t('chat.stopGenerating')}
              onclick={stopGeneration}
            >
              <Square size={20} />
            </button>
          </Tooltip>
        {:else}
          <Tooltip
            text={anonymousBlocked
              ? $t('chat.signInContinue')
              : wouldExceedLimit
                ? $t('chat.tokenLimit')
                : isRecording
                  ? $t('chat.stopRecordingFirst')
                  : $t('chat.sendMessage')}
          >
            <button
              class="send-button"
              type="button"
              aria-label={$t('chat.sendMessage')}
              onclick={sendMessage}
              disabled={!canSend}
            >
              <ArrowUp size={20} />
            </button>
          </Tooltip>
        {/if}
      </div>
    </div>
  </div>
  {#if anonymousBlocked}
    <div
      id="anonymous-limits"
      class="anonymous-limits"
    >
      <Info size={14} />
      <span
        >{hasAttachments || anonymousHistoryBlocked
          ? $t('chat.guestAttachments')
          : $t('chat.guestLimitReached')}.</span
      >
      <button
        type="button"
        onclick={openKeySettings}>{$t('chat.signInContinue')}</button
      >
    </div>
  {/if}
{/if}

{#if previewImage}
  <ImagePreviewModal
    image={previewImage}
    onClose={() => (previewImage = null)}
  />
{/if}

{#if previewTranscription}
  <TranscriptionPreviewModal
    file={previewTranscription}
    onClose={() => (previewTranscription = null)}
  />
{/if}

<style>
  .chat-input-wrapper {
    margin-top: auto;
    margin-bottom: 8px;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    border-radius: 1rem;
    border: 1px solid var(--color-border);
    background-color: var(--color-bg-surface);
    box-shadow: 0 9px 30px rgba(0, 0, 0, 0.08);
    transition: border-color 0.2s;
    position: relative;
  }

  .chat-input-wrapper:focus-within {
    border-color: var(--color-accent);
  }

  .chat-input {
    width: 100%;
    border: none;
    background: none;
    color: var(--color-text-primary);
    font-size: 1rem;
    outline: none;
    resize: none;
    min-height: 24px;
    max-height: 200px;
    overflow-y: auto;
    font-family: inherit;
    scrollbar-width: none;
    padding-top: 0.5rem;
  }

  .chat-input:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .chat-input::placeholder {
    color: var(--color-text-secondary);
    opacity: 1;
  }

  .anonymous-limits {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
    padding: 0 0.25rem;
    margin-bottom: 8px;
    color: var(--color-text-secondary);
    font-size: 0.75rem;
  }

  .failed-recording {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    color: var(--color-text-secondary);
    font-size: 0.875rem;
  }

  .failed-recording button,
  .anonymous-limits button {
    border: none;
    padding: 0;
    background: none;
    color: var(--color-accent);
    text-decoration: underline;
    font: inherit;
    cursor: pointer;
  }

  .failed-recording button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .guest-attach {
    gap: 0.375rem;
  }

  .button-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    row-gap: 0.25rem;
  }

  .left-buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
  }

  .right-buttons {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }

  .left-buttons :global(.attach-button) {
    background: none;
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--color-text-secondary);
    transition: color 0.2s;
    font-size: 0.875rem;
    justify-self: flex-end;
    height: 32px;
  }

  .left-buttons :global(.attach-button:hover) {
    color: var(--color-text-primary);
  }

  .left-buttons :global(.attach-button:disabled) {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .left-buttons :global(.attach-button.recording),
  .left-buttons :global(.attach-button.recording:hover) {
    color: var(--color-danger-text);
    font-variant-numeric: tabular-nums;
  }

  .send-button {
    background: none;
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--color-text-secondary);
    transition: color 0.2s;
    padding: 0;
  }

  .send-button:hover {
    color: var(--color-text-primary);
  }

  .send-button.stop {
    color: var(--color-text-secondary);
    transition: color 0.2s;
  }

  .send-button.stop:hover {
    color: var(--color-danger-text);
  }

  .send-button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .attached-files {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--color-border);
    margin-bottom: 0.5rem;
  }

  .model-controls {
    display: flex;
    align-items: stretch;
    gap: 0.5rem;
    height: 100%;
  }

  /* On mobile the attach labels are hidden visually but kept in the
     accessibility tree so the buttons retain their accessible names. */
  @media (max-width: 768px) {
    .left-buttons :global(.attach-label) {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
  }
</style>
