import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { modelConfig } from '../src/lib/models';
import * as web from './helpers/web';

function settingsSection(page: Page, heading: string) {
  return page.locator('section', {
    has: page.getByRole('heading', { name: heading, exact: true }),
  });
}

async function storedChatCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const stored = localStorage.getItem('privatemode_chats');
    return stored ? (JSON.parse(stored) as unknown[]).length : 0;
  });
}

test('static build protects every JavaScript module with SRI', async () => {
  const buildDir = process.env.WEB_APP_DIR ?? 'build';
  const html = await readFile(join(buildDir, 'index.html'), 'utf8');
  const maps = [
    ...html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g),
  ];
  expect(maps).toHaveLength(1);
  const { integrity } = JSON.parse(maps[0][1]);
  const assetDir = join(buildDir, '_app/immutable');
  const modules = (await readdir(assetDir, { recursive: true })).filter(
    (file) => file.endsWith('.js'),
  );
  expect(modules.length).toBeGreaterThan(0);
  expect(Object.keys(integrity)).toHaveLength(modules.length);
  for (const file of modules) {
    const bytes = await readFile(join(assetDir, file));
    const hash = createHash('sha384').update(bytes).digest('base64');
    expect(integrity[`/_app/immutable/${file}`]).toBe(`sha384-${hash}`);
  }

  const preloads = html.match(/<link\b[^>]*\brel="modulepreload"[^>]*>/g) ?? [];
  expect(preloads.length).toBeGreaterThan(0);
  for (const link of preloads) {
    const href = link.match(/\bhref="([^"]+)"/)?.[1];
    expect(href).toBeTruthy();
    const bytes = await readFile(join(buildDir, href!));
    const hash = createHash('sha384').update(bytes).digest('base64');
    expect(link).toContain(`integrity="sha384-${hash}"`);
    expect(link).toMatch(/\scrossorigin(?:\s|=|>)/);
  }
});

test('static build allows only its own inline scripts', async () => {
  const buildDir = process.env.WEB_APP_DIR ?? 'build';
  const html = await readFile(join(buildDir, 'index.html'), 'utf8');
  expect(html.indexOf('<meta charset="utf-8" />')).toBeGreaterThan(0);
  expect(html.indexOf('<meta charset="utf-8" />')).toBeLessThan(1024);
  const meta = html.match(
    /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/,
  );
  expect(meta).not.toBeNull();
  expect(meta!.index).toBeLessThan(html.indexOf('<script'));
  const scriptSrc = meta![1]
    .split('; ')
    .find((directive) => directive.startsWith('script-src '));
  expect(scriptSrc).toBeDefined();
  expect(scriptSrc).not.toContain("'unsafe-inline'");
  const scripts = [
    ...html.matchAll(/<script(?: type="importmap")?>([\s\S]*?)<\/script>/g),
  ];
  expect(scripts.length).toBeGreaterThan(0);
  expect(html.match(/<script\b/g)).toHaveLength(scripts.length);
  for (const [, content] of scripts) {
    const hash = createHash('sha256').update(content).digest('base64');
    expect(scriptSrc).toContain(`'sha256-${hash}'`);
  }
});

test('should provide localized system prompts for every model', () => {
  for (const model of Object.values(modelConfig)) {
    expect(model.systemPrompt.en).toContain(model.displayName);
    expect(model.systemPrompt.de).toContain(model.displayName);
    expect(model.systemPrompt.de).toContain(
      'Antworte standardmäßig auf Deutsch',
    );
    expect(model.systemPrompt.de).not.toBe(model.systemPrompt.en);
  }
});

test.describe('General functionality', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
  });

  test('should display main page with chat input', async ({ page }) => {
    await expect(page.getByPlaceholder('Type a message...')).toBeVisible();
  });

  test('should offer files without video in the attachment picker', async ({
    page,
  }) => {
    const accept = await page
      .locator('input[type="file"][accept*=".md"]')
      .getAttribute('accept');
    const types = accept!.split(',');

    expect(types).toEqual(expect.arrayContaining(['.pdf', '.mp3']));
    expect(
      types.filter((type) =>
        /^(video\/|audio\/\*)|^\.(mp4|mpeg|webm|mov)$/.test(type),
      ),
    ).toEqual([]);
  });

  test('should have sidebar with navigation', async ({ page }) => {
    await expect(page.locator('.new-chat-btn')).toBeVisible();
    await expect(page.locator('a[href="/settings"]')).toBeVisible();
  });

  test('should navigate to settings page', async ({ page }) => {
    await page.locator('a[href="/settings"]').click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  });
});

test.describe('Settings page', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
    await page.locator('a[href="/settings"]').click();
  });

  test('should display settings with theme picker', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Appearance' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'System', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Light')).toBeVisible();
    await expect(page.getByText('Dark')).toBeVisible();
  });

  test('should switch theme', async ({ page }) => {
    const darkButton = page.locator('.theme-option', { hasText: 'Dark' });
    await darkButton.click();
    await expect(darkButton).toHaveClass(/active/);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      '#18181B',
    );
  });

  test('should switch to German and persist the language', async ({ page }) => {
    await page.getByRole('button', { name: 'German', exact: true }).click();

    await expect(
      page.getByRole('heading', { name: 'Einstellungen', exact: true }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.getByText('Darstellung', { exact: true })).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Einstellungen', exact: true }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');

    const chat = web.createTestChat({
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Hallo!',
          reasoning: 'Kurze Begründung',
          thoughtDurationMs: 100,
          timestamp: Date.now(),
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.locator('.back-btn').click();
    await page.reload();
    await page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' })
      .click();
    await expect(page.getByText('0,1 Sekunden nachgedacht')).toBeVisible();
  });

  test('should navigate back to chat', async ({ page }) => {
    await page.locator('.back-btn').click();
    await expect(page.getByPlaceholder('Type a message...')).toBeVisible();
  });

  test('should delete all chats', async ({ page }) => {
    // Go back to inject a chat first
    await page.goto('/');
    await web.waitForAppReady(page);

    const chat = web.createTestChat();
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);

    await expect(
      page.locator('.chat-item-wrapper').filter({ hasText: 'Test Chat' }),
    ).toBeVisible();

    // Navigate to settings and delete all chats
    await page.locator('a[href="/settings"]').click();
    await page.locator('.danger-btn').click();
    await page.locator('.confirm-danger-btn').click();

    // Should redirect to chat page with no chats
    await web.waitForAppReady(page);
    await expect(
      page.locator('.chat-item-wrapper').filter({ hasText: 'Test Chat' }),
    ).not.toBeVisible();
  });
});

test.describe('Chat storage', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
  });

  test('should persist chats across navigation', async ({ page }) => {
    const chat = web.createTestChat();
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);

    await expect(
      page.locator('.chat-item-wrapper').filter({ hasText: 'Test Chat' }),
    ).toBeVisible();

    await page.locator('a[href="/settings"]').click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

    await page.locator('.back-btn').click();

    await expect(
      page.locator('.chat-item-wrapper').filter({ hasText: 'Test Chat' }),
    ).toBeVisible();
  });

  test('should delete chat from sidebar', async ({ page }) => {
    const chat = web.createTestChat();
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);

    page.on('dialog', (dialog) => dialog.accept());

    const chatItem = page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' });
    await chatItem.hover();

    const deleteButton = chatItem.locator('button.delete-btn');
    await deleteButton.click();

    await expect(
      page.locator('.chat-item-wrapper').filter({ hasText: 'Test Chat' }),
    ).not.toBeVisible();
  });

  test('should rename chat from sidebar', async ({ page }) => {
    const chat = web.createTestChat();
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);

    const chatItem = page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' });
    await chatItem.hover();

    const renameButton = chatItem.locator('button.rename-btn');
    await renameButton.click();

    const renameInput = page.locator('input.rename-input');
    await renameInput.fill('New Name');
    await renameInput.press('Enter');

    await expect(
      page.locator('.chat-item-wrapper').filter({ hasText: 'New Name' }),
    ).toBeVisible();
    await expect(
      page.locator('.chat-item-wrapper').filter({ hasText: 'Test Chat' }),
    ).not.toBeVisible();
  });

  test('should branch off a chat whose model was retired', async ({ page }) => {
    const chat = web.createTestChat({
      modelId: 'retired-model',
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'user',
          content: 'Hello',
          timestamp: Date.now(),
        },
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Hi there.',
          timestamp: Date.now() + 1,
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.evaluate((id) => {
      localStorage.setItem('privatemode_current_chat', id);
    }, chat.id);
    await page.reload();

    const banner = page.locator('.chat-error-banner');
    await expect(banner).toContainText('retired-model', { timeout: 60000 });
    await banner
      .getByRole('button', { name: 'branch off from the last message' })
      .click();

    // The branch must not inherit the retired model.
    await expect(page.locator('.chat-error-banner')).not.toBeVisible();
    await expect(page.getByPlaceholder('Type a message...')).toBeVisible();
    await expect(
      page.locator('.message.assistant').filter({ hasText: 'Hi there.' }),
    ).toBeVisible();
    const modelButton = page.locator('.model-picker .model-button');
    await expect(modelButton).not.toHaveClass(/disabled/);
    await expect(modelButton).not.toContainText('retired-model');
  });

  test('should keep storage consistent when a branch does not fit', async ({
    page,
  }) => {
    // Chromium caps localStorage at about 5 MB per origin. Branching
    // duplicates the chat, so a chat above half of that can't be branched.
    const chat = web.createTestChat({
      title: 'Big Chat',
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'user',
          content: 'Summarize this file.',
          attachedFiles: [{ name: 'big.txt', content: 'x'.repeat(3_000_000) }],
          timestamp: Date.now(),
        },
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'It is a lot of x.',
          timestamp: Date.now() + 1,
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.evaluate((id) => {
      localStorage.setItem('privatemode_current_chat', id);
    }, chat.id);
    await page.reload();
    await web.waitForAppReady(page);

    const assistantMessage = page
      .locator('.message.assistant')
      .filter({ hasText: 'It is a lot of x.' });
    await assistantMessage.hover();
    await assistantMessage.locator('.branch-message-button').click();

    await expect(page.locator('.toast.error')).toContainText(
      'Chat history storage is full',
    );
    await expect(page.locator('.chat-item-wrapper')).toHaveCount(1);
    expect(await storedChatCount(page)).toBe(1);

    // Deleting a chat must still free up space after the failed branch.
    page.on('dialog', (dialog) => dialog.accept());
    const chatItem = page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Big Chat' });
    await chatItem.hover();
    await chatItem.locator('button.delete-btn').click();

    await expect(page.locator('.chat-item-wrapper')).toHaveCount(0);
    expect(await storedChatCount(page)).toBe(0);
  });

  test('should identify assistant messages as Privatemode AI', async ({
    page,
  }) => {
    const chat = web.createTestChat({
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Hello from the assistant.',
          timestamp: Date.now(),
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);

    await page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' })
      .click();

    await expect(page.locator('.message.assistant .role')).toHaveText(
      'Privatemode AI',
    );
  });
});

test.describe('Model interaction', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
  });

  test('should fetch available models', async ({ page }) => {
    const modelPicker = page.locator('.model-button');
    await expect(modelPicker).toBeVisible();
    await modelPicker.click();

    const modelOptions = page.locator('.model-option');
    await expect(modelOptions).not.toHaveCount(0, { timeout: 30000 });
  });

  test('should send a message and receive a response', async ({ page }) => {
    const textarea = page.getByPlaceholder('Type a message...');
    await textarea.fill('Say "Smoke test completed" and nothing else.');

    const sendButton = page.locator('.send-button');
    await expect(sendButton).toBeEnabled({ timeout: 30000 });
    await sendButton.click();

    await expect(
      page.getByText('Say "Smoke test completed" and nothing else.'),
    ).toBeVisible();

    await expect(
      page
        .locator('.message.assistant')
        .filter({ hasText: /Smoke test completed/i }),
    ).toBeVisible({ timeout: 30000 });
  });

  test('should handle stop generation', async ({ page }) => {
    const textarea = page.getByPlaceholder('Type a message...');
    await textarea.fill('Write a long story about a journey.');

    const sendButton = page.locator('.send-button:not(.stop)');
    await expect(sendButton).toBeEnabled({ timeout: 30000 });
    await sendButton.click();

    const stopButton = page.locator('.send-button.stop');
    await expect(stopButton).toBeVisible({ timeout: 5000 });
    await stopButton.click();

    await expect(stopButton).toBeHidden({ timeout: 5000 });
    await expect(sendButton).toBeVisible({ timeout: 5000 });
  });

  test('should maintain chat history across sessions', async ({ page }) => {
    const textarea = page.getByPlaceholder('Type a message...');
    await textarea.fill('Remember the number 42.');

    const sendButton = page.locator('.send-button');
    await expect(sendButton).toBeEnabled({ timeout: 30000 });
    await sendButton.click();

    await expect(
      page
        .locator('.message.user')
        .filter({ hasText: /Remember the number 42./i }),
    ).toBeVisible({ timeout: 30000 });

    await page.reload();
    await web.waitForAppReady(page);

    await expect(
      page
        .locator('.message.user')
        .filter({ hasText: /Remember the number 42./i }),
    ).toBeVisible();
  });
});

test.describe('Security page', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
  });

  test('should display security status sections', async ({ page }) => {
    const securityLink = page.locator('a.security-info[href="/security"]');
    await expect(securityLink).toBeVisible({ timeout: 30000 });
    await securityLink.click();

    await expect(
      page.getByRole('heading', { name: 'Security', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Remote attestation')).toBeVisible();
    await expect(page.getByText('Reproducible software')).toBeVisible();
    await expect(page.getByText('Hardware-based security')).toBeVisible();
  });

  test('should display manifest hash after loading', async ({ page }) => {
    const securityLink = page.locator('a.security-info[href="/security"]');
    await expect(securityLink).toBeVisible({ timeout: 30000 });
    await securityLink.click();

    await expect(page.getByText('Manifest hash (SHA-256)')).toBeVisible({
      timeout: 10000,
    });
    const manifestBlock = page.locator('.data-block', {
      hasText: 'Manifest hash (SHA-256)',
    });
    await expect(manifestBlock.locator('.data-value')).toBeVisible();
  });
});

test.describe('Anonymous limits', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
  });

  test('should require an API key for document uploads', async ({ page }) => {
    const fileContent = 'This is a test document with important information.';

    await expect(
      page.getByRole('button', {
        name: 'Add an API key to upload documents, images, or audio',
        exact: true,
      }),
    ).toBeEnabled();
    await expect(page.getByText('Guest chat', { exact: true })).toBeVisible();
    const allowance = page.getByRole('region', {
      name: 'Guest chat',
      exact: true,
    });
    await expect(
      allowance.getByLabel('0/1000 conversation characters', { exact: true }),
    ).toBeVisible();
    await expect(
      allowance.getByText('Includes your messages and AI replies.'),
    ).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: 'Add an API key for longer chats and uploads',
      }),
    ).toBeVisible();
    const fileInput = page.locator('input[type="file"][accept*=".md"]');

    await fileInput.setInputFiles({
      name: 'test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(fileContent),
    });

    await expect(page.getByText('test.txt', { exact: true })).not.toBeVisible();
    await expect(page.locator('.send-button')).toBeDisabled();
  });

  test('should reject anonymous image attachments', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('privatemode_selected_model', 'glm-flash-latest');
    });
    await page.reload();
    await expect(page.getByPlaceholder('Type a message...')).toBeVisible();

    const imageInput = page.locator('input[type="file"][accept*="image/png"]');

    await imageInput.setInputFiles({
      name: 'image.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/ax8L9sAAAAASUVORK5CYII=',
        'base64',
      ),
    });

    await expect(
      page.getByText('image.png', { exact: true }),
    ).not.toBeVisible();
    await expect(page.getByPlaceholder('Type a message...')).toHaveValue('');
    await expect(page.locator('.send-button')).toBeDisabled();
  });

  test('should count Unicode characters and explain the conversation limit', async ({
    page,
  }) => {
    const textarea = page.getByPlaceholder('Type a message...');
    await textarea.fill('😀'.repeat(1000));
    await expect(
      page.getByLabel('1000/1000 conversation characters', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: 'Add an API key for longer chats and uploads',
      }),
    ).toBeVisible();
    await expect(page.locator('.send-button')).toBeEnabled();
    await textarea.press('End');
    await textarea.press('a');
    await expect(
      page.getByLabel('1001/1000 conversation characters', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', {
        name: 'Add an API key to continue this chat',
      }),
    ).toBeVisible();
    await expect(page.locator('.send-button')).toBeDisabled();
    await textarea.press('Enter');
    await expect(textarea).toHaveValue('😀'.repeat(1000) + 'a');
    await textarea.press('Backspace');
    await expect(
      page.getByRole('button', {
        name: 'Add an API key for longer chats and uploads',
      }),
    ).toBeVisible();
    await expect(page.locator('.send-button')).toBeEnabled();
  });

  test('should include conversation history in the anonymous limit', async ({
    page,
  }) => {
    const modelId = await page.evaluate(() =>
      localStorage.getItem('privatemode_selected_model'),
    );
    expect(modelId).toBeTruthy();
    const chat = web.createTestChat({
      modelId: modelId!,
      messages: [
        {
          id: 'user',
          role: 'user',
          content: 'a'.repeat(173),
          timestamp: Date.now(),
        },
        {
          id: 'assistant',
          role: 'assistant',
          content: 'b'.repeat(327),
          timestamp: Date.now() + 1,
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.evaluate(
      (id) => localStorage.setItem('privatemode_current_chat', id),
      chat.id,
    );
    await page.reload();
    await web.waitForAppReady(page);
    const textarea = page.getByPlaceholder('Type a message...');
    await textarea.fill('c'.repeat(500));
    await expect(
      page.getByLabel('1000/1000 conversation characters', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('.send-button')).toBeEnabled();
    await textarea.press('End');
    await textarea.press('d');
    await expect(
      page.getByLabel('1001/1000 conversation characters', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('.send-button')).toBeDisabled();
  });

  test('should explain an exhausted conversation before the user types again', async ({
    page,
  }) => {
    const modelId = await page.evaluate(() =>
      localStorage.getItem('privatemode_selected_model'),
    );
    expect(modelId).toBeTruthy();
    const chat = web.createTestChat({
      modelId: modelId!,
      messages: [
        {
          id: 'user',
          role: 'user',
          content: 'a'.repeat(173),
          timestamp: Date.now(),
        },
        {
          id: 'assistant',
          role: 'assistant',
          content: 'b'.repeat(827),
          timestamp: Date.now() + 1,
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.evaluate(
      (id) => localStorage.setItem('privatemode_current_chat', id),
      chat.id,
    );
    await page.reload();
    await web.waitForAppReady(page);
    await expect(page.getByPlaceholder('Type a message...')).toHaveValue('');
    const allowance = page.getByRole('region', {
      name: 'Guest chat',
      exact: true,
    });
    await expect(
      allowance.getByLabel('1000/1000 conversation characters', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(allowance.getByRole('status')).toHaveText(
      'Conversation limit reached. Add an API key to continue this chat.',
    );
    await expect(
      page.getByRole('button', {
        name: 'Add an API key to continue this chat',
        exact: true,
      }),
    ).toBeVisible();
  });
});

test.describe('Content security policy', () => {
  test.beforeEach(async ({ page }) => {
    await web.recordPolicyViolations(page);
    await web.resetApp(page);
  });

  test('should run every page within the policy', async ({ page }) => {
    const securityLink = page.locator('a.security-info[href="/security"]');
    await expect(securityLink).toBeVisible({ timeout: 30000 });
    await securityLink.click();
    await expect(page.getByText('Manifest hash (SHA-256)')).toBeVisible({
      timeout: 10000,
    });
    await page.locator('a[href="/settings"]').click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    expect(await web.policyViolations(page)).toEqual([]);
  });

  test('should render no images from answers', async ({ page }) => {
    const chat = web.createTestChat({
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content:
            'Before ![remote](https://example.org/remote.png) ' +
            '<a href="https://example.org/"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></a> after',
          timestamp: Date.now(),
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);
    await page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' })
      .click();

    const content = page.locator('.message.assistant .message-content');
    await expect(content.getByText(/Before/)).toBeVisible();
    await expect(content.locator('img')).toHaveCount(0);
    expect(await web.policyViolations(page)).toEqual([]);
  });
});

test.describe('API key', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
    await page.locator('a[href="/settings"]').click();
  });

  test('should save an API key and remove it in every tab', async ({
    page,
  }) => {
    const apiKeySection = settingsSection(page, 'API key');
    await apiKeySection.getByLabel('API key').fill('  pm-test-1234 ');
    await apiKeySection.getByRole('button', { name: 'Save' }).click();
    const updateLink = page.getByRole('link', { name: 'Update your API key' });
    await expect(updateLink).toBeVisible({ timeout: 60000 });
    await expect(page.getByText('…1234', { exact: true })).toBeVisible();
    expect(
      await page.evaluate(() => localStorage.getItem('privatemode_api_key')),
    ).toBe('pm-test-1234');

    const otherTab = await page.context().newPage();
    await otherTab.goto('/');
    await expect(otherTab.getByText('…1234', { exact: true })).toBeVisible();

    await updateLink.click();
    await expect(
      page.getByText('The API key ending in 1234 is in use.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Remove API key' }).click();
    expect(
      await page.evaluate(() => localStorage.getItem('privatemode_api_key')),
    ).toBeNull();
    await expect(
      otherTab.getByRole('button', { name: 'Add API key', exact: true }),
    ).toBeVisible();
    await expect(otherTab.getByText('Guest chat', { exact: true })).toBeVisible(
      { timeout: 60000 },
    );
  });
});

test.describe('Web search', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
  });

  test('should keep the search token in this browser and need an API key', async ({
    page,
  }) => {
    await page.locator('a[href="/settings"]').click();
    const section = settingsSection(page, 'Web search');
    await section.getByLabel('Search access token').fill(' search-token ');
    await section.getByRole('button', { name: 'Save' }).click();
    await expect(
      section.getByText('An access token is saved in this browser.'),
    ).toBeVisible();
    expect(
      await page.evaluate(() =>
        localStorage.getItem('privatemode_search_token'),
      ),
    ).toBe('search-token');

    await page.locator('.back-btn').click();
    await web.waitForAppReady(page);
    await expect(
      page.getByRole('button', { name: /Always allow them$/ }),
    ).toHaveCount(0);

    await page.locator('a[href="/settings"]').click();
    await section.getByRole('button', { name: 'Remove access token' }).click();
    expect(
      await page.evaluate(() =>
        localStorage.getItem('privatemode_search_token'),
      ),
    ).toBeNull();
  });

  test("should start new chats with the chosen web access and branches with their source's", async ({
    page,
  }) => {
    const allowedChats = () =>
      page.evaluate(() =>
        (
          JSON.parse(localStorage.getItem('privatemode_chats') ?? '[]') as {
            alwaysAllowWebAccess?: boolean;
          }[]
        ).map((chat) => chat.alwaysAllowWebAccess === true),
      );
    const answeredChat = (title: string, alwaysAllowWebAccess?: true) =>
      web.createTestChat({
        title,
        alwaysAllowWebAccess,
        messages: [
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: 'Answer',
            timestamp: Date.now(),
          },
        ],
      });
    const branch = async (title: string) => {
      await page
        .locator('.chat-item-wrapper')
        .filter({ hasText: title })
        .click();
      await page.locator('.message.assistant .branch-message-button').click();
    };
    await web.injectTestChat(page, answeredChat('Asking Chat'));
    await web.injectTestChat(page, answeredChat('Allowing Chat', true));
    await page.reload();
    await web.waitForAppReady(page);
    await page.locator('.new-chat-btn').click();
    await expect.poll(allowedChats).toEqual([false, true, false]);

    await page.locator('a[href="/settings"]').click();
    const section = settingsSection(page, 'Web search');
    const allow = section.getByRole('button', { name: 'Always allow' });
    const ask = section.getByRole('button', { name: 'Ask before each one' });
    await expect(ask).toHaveAttribute('aria-pressed', 'true');
    await allow.click();
    await page.reload();
    await expect(allow).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.new-chat-btn').click();
    await expect.poll(allowedChats).toEqual([false, true, false, true]);

    await branch('Asking Chat');
    await expect.poll(allowedChats).toEqual([false, true, false, true, false]);

    await page.locator('a[href="/settings"]').click();
    await ask.click();
    await branch('Allowing Chat');
    await expect
      .poll(allowedChats)
      .toEqual([false, true, false, true, false, true]);
    await page.locator('.new-chat-btn').click();
    await expect
      .poll(allowedChats)
      .toEqual([false, true, false, true, false, true, false]);
  });

  test('should start new chats with the web access chosen in another tab', async ({
    page,
  }) => {
    const otherTab = await page.context().newPage();
    await otherTab.goto('/settings');
    await page.locator('a[href="/settings"]').click();
    await settingsSection(page, 'Web search')
      .getByRole('button', { name: 'Always allow' })
      .click();

    await expect(
      settingsSection(otherTab, 'Web search').getByRole('button', {
        name: 'Always allow',
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    await otherTab.locator('.new-chat-btn').click();
    await expect
      .poll(() =>
        otherTab.evaluate(() =>
          (
            JSON.parse(localStorage.getItem('privatemode_chats') ?? '[]') as {
              alwaysAllowWebAccess?: boolean;
            }[]
          ).map((chat) => chat.alwaysAllowWebAccess === true),
        ),
      )
      .toEqual([true]);
  });

  test('should show each web access between the text before and after it', async ({
    page,
  }) => {
    const chat = web.createTestChat({
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Before\n\nAfter',
          timestamp: Date.now(),
          toolSteps: [
            {
              id: crypto.randomUUID(),
              request: { tool: 'searxng_web_search', query: 'between' },
              status: 'done',
              at: { content: 6, reasoning: 0 },
            },
          ],
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);
    await page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' })
      .click();

    await expect(page.getByText('between', { exact: true })).toBeVisible();
    expect(
      await page
        .locator('.message.assistant')
        .evaluate((message) =>
          [...message.querySelectorAll('.message-content, .tool-steps')].map(
            (element) =>
              element.classList.contains('tool-steps')
                ? 'steps'
                : element.textContent?.trim(),
          ),
        ),
    ).toEqual(['Before', 'steps', 'After']);
  });

  test('should show the full query and address of each web access before the answer', async ({
    page,
  }) => {
    const query =
      'privatemode confidential computing "attestation" site:example.org ' +
      'a deliberately long query that has to stay complete on the screen';
    const url =
      'https://example.org/a/very/long/path/that/must/not/be/cut?with=query&and=more#fragment';
    const chat = web.createTestChat({
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: 'Answer',
          timestamp: Date.now(),
          toolSteps: [
            {
              id: crypto.randomUUID(),
              request: {
                tool: 'searxng_web_search',
                query,
                timeRange: 'week',
              },
              status: 'done',
            },
            {
              id: crypto.randomUUID(),
              request: { tool: 'web_url_read', url },
              status: 'declined',
            },
          ],
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);
    await page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' })
      .click();

    const steps = page.getByRole('list', { name: 'Web access' });
    await expect(steps.getByText(query, { exact: true })).toBeVisible();
    await expect(steps.getByText(url, { exact: true })).toBeVisible();
    await expect(steps.getByText('Time range: past week')).toBeVisible();
    await expect(steps.getByText('Done', { exact: true })).toBeVisible();
    await expect(steps.getByText('Skipped', { exact: true })).toBeVisible();
    expect(
      await steps.evaluate((list) => {
        const answer = list.closest('.message')?.querySelector('.message-content');
        return (
          answer !== null &&
          answer !== undefined &&
          (list.compareDocumentPosition(answer) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
            0
        );
      }),
    ).toBe(true);
    expect(
      await steps
        .locator('.tool-step-target')
        .evaluateAll((targets) =>
          targets.every(
            (target) =>
              target.scrollWidth <= target.clientWidth &&
              target.scrollHeight <= target.clientHeight,
          ),
        ),
    ).toBe(true);
  });

  test('should settle unanswered web accesses after a reload', async ({
    page,
  }) => {
    const chat = web.createTestChat({
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: '',
          timestamp: Date.now(),
          toolSteps: [
            {
              id: crypto.randomUUID(),
              request: { tool: 'searxng_web_search', query: 'pending query' },
              status: 'pending',
            },
            {
              id: crypto.randomUUID(),
              request: { tool: 'web_url_read', url: 'https://example.org/' },
              status: 'running',
            },
          ],
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);
    await page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' })
      .click();

    const steps = page.getByRole('list', { name: 'Web access' });
    await expect(steps.getByText('Skipped', { exact: true })).toBeVisible();
    await expect(steps.getByText('Failed', { exact: true })).toBeVisible();
    await expect(steps.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  });
});

test.describe('Answer markup', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
  });

  test('should keep answers to their own text, links and code', async ({
    page,
  }) => {
    await page
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write']);
    const chat = web.createTestChat({
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content:
            '<p class="tool-step">Text</p><style>p{color:red}</style>' +
            '<a href="//example.org/" style="color:red" popover>Source</a>' +
            '<dialog id="extra">Extra</dialog>' +
            '<button commandfor="extra" command="show-modal">Open</button>' +
            '<button class="copy-button">Forged</button>' +
            '<div class="code-block-wrapper"><code>Other</code></div>' +
            '<span data-theme="dark" aria-label="Approve">Plain</span>\n\n' +
            '```js\nconst answer = 42;\n```',
          timestamp: Date.now(),
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);
    await page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' })
      .click();

    const content = page.locator('.message.assistant .message-content');
    await expect(content.getByText('Text')).toBeVisible();
    await expect(content.locator('.tool-step')).toHaveCount(0);
    await expect(content.locator('style, dialog')).toHaveCount(0);
    await expect(content.getByText('Plain')).toBeVisible();
    await expect(content.locator('[data-theme], [aria-label]')).toHaveCount(0);
    await expect(content.getByRole('button', { name: 'Open' })).toHaveCount(0);
    await expect(
      content.getByRole('button', { name: 'Forged' }),
    ).toHaveCount(0);
    const link = content.getByRole('link', { name: 'Source' });
    await expect(link).not.toHaveAttribute('style');
    await expect(link).not.toHaveAttribute('popover');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const codeBlock = content.locator('.code-block-wrapper');
    await expect(codeBlock).toHaveCount(1);
    await expect(codeBlock.locator('code')).toHaveText('const answer = 42;');
    await codeBlock.hover();
    await codeBlock.locator('.copy-button').click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('const answer = 42;');
  });
});

test.describe('Settings secrets', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
    await page.locator('a[href="/settings"]').click();
  });

  for (const [heading, label] of [
    ['API key', 'API key'],
    ['Web search', 'Search access token'],
  ]) {
    test(`should give the ${label} field its own row`, async ({ page }) => {
      const section = settingsSection(page, heading);
      const input = await section.getByLabel(label).boundingBox();
      const save = await section
        .getByRole('button', { name: 'Save' })
        .boundingBox();
      const area = await section.boundingBox();
      expect(input).not.toBeNull();
      expect(save).not.toBeNull();
      expect(area).not.toBeNull();
      expect(input!.width).toBeGreaterThan(area!.width * 0.8);
      expect(save!.y).toBeGreaterThanOrEqual(input!.y + input!.height);
    });
  }
});

test.describe('Invite link', () => {
  test.beforeEach(async ({ page }) => {
    await web.resetApp(page);
  });

  async function stored(page: Page) {
    return page.evaluate(() => ({
      apiKey: localStorage.getItem('privatemode_api_key'),
      searchToken: localStorage.getItem('privatemode_search_token'),
    }));
  }

  test('should save the keys of an invite link and clean the address', async ({
    page,
  }) => {
    await page.goto('/settings#api-key=pm-invite-1234&search-token=invite-token');

    await expect
      .poll(() => stored(page))
      .toEqual({ apiKey: 'pm-invite-1234', searchToken: 'invite-token' });
    expect(new URL(page.url()).hash).toBe('');
    expect(new URL(page.url()).pathname).toBe('/settings');
  });

  test('should ask before an invite link replaces saved keys', async ({
    page,
  }) => {
    await page.evaluate(() =>
      localStorage.setItem('privatemode_api_key', 'pm-old'),
    );
    const answers = ['dismiss', 'accept'];
    const dialogs: string[] = [];
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.message());
      if (answers.shift() === 'accept') await dialog.accept();
      else await dialog.dismiss();
    });

    await page.goto('/settings#api-key=pm-new');
    await expect.poll(() => dialogs.length).toBe(1);
    expect(new URL(page.url()).hash).toBe('');
    expect((await stored(page)).apiKey).toBe('pm-old');

    await page.evaluate(() => {
      location.hash = 'api-key=pm-newer';
    });
    await expect
      .poll(async () => (await stored(page)).apiKey)
      .toBe('pm-newer');
    expect(dialogs).toHaveLength(2);
    expect(new URL(page.url()).hash).toBe('');
  });

  test('should keep links in answers from saving keys', async ({ page }) => {
    const { host } = new URL(page.url());
    const chat = web.createTestChat({
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content:
            '[Settings](/settings#api-key=pm-link) ' +
            '[Here](#search-token=link-token) ' +
            `[Secure](https://${host}/#api-key=pm-link) ` +
            '[Elsewhere](https://example.org/#api-key=pm-link)',
          timestamp: Date.now(),
        },
      ],
    });
    await web.injectTestChat(page, chat);
    await page.reload();
    await web.waitForAppReady(page);
    await page
      .locator('.chat-item-wrapper')
      .filter({ hasText: 'Test Chat' })
      .click();

    const content = page.locator('.message.assistant .message-content');
    await expect(content.getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'href',
      '/settings',
    );
    await expect(content.getByRole('link', { name: 'Secure' })).toHaveAttribute(
      'href',
      '/',
    );
    await expect(content.getByRole('link', { name: 'Elsewhere' })).toHaveAttribute(
      'href',
      'https://example.org/#api-key=pm-link',
    );
    await content.getByRole('link', { name: 'Here', exact: true }).click();
    expect(new URL(page.url()).hash).toBe('');
    expect(await stored(page)).toEqual({ apiKey: null, searchToken: null });
  });

  test('should copy an invite link with the entered keys', async ({ page }) => {
    await page
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.locator('a[href="/settings"]').click();
    const section = settingsSection(page, 'Invite link');
    await section.getByLabel('API key for the invite link').fill(' pm-share ');
    await section
      .getByLabel('Search access token for the invite link')
      .fill('share token');
    await section.getByRole('button', { name: 'Copy invite link' }).click();

    const origin = new URL(page.url()).origin;
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(`${origin}/#api-key=pm-share&search-token=share+token`);
  });
});

for (const viewport of [
  { width: 360, height: 740 },
  { width: 820, height: 1180 },
]) {
  test.describe(`Composer ${viewport.width} pixels wide`, () => {
    test.use({ viewport });

    test('should keep every control inside the composer with five controls on the left', async ({
      page,
    }) => {
      await web.resetApp(page);
      await page.locator('.left-buttons').evaluate((controls) => {
        const control = controls.querySelector('button')!;
        for (let i = 0; i < 3; i++) controls.append(control.cloneNode(true));
      });
      await expect(page.locator('.left-buttons button')).toHaveCount(5);
      const composer = await page.locator('.chat-input-wrapper').boundingBox();
      const composerEnd = composer!.x + composer!.width;
      const controlEnds = await page
        .locator('.button-row button')
        .evaluateAll((buttons) =>
          buttons.map((button) => button.getBoundingClientRect().right),
        );

      expect(
        Math.max(...controlEnds),
        `controls end at ${controlEnds.join(', ')}, composer at ${composerEnd}`,
      ).toBeLessThanOrEqual(composerEnd);
      expect(composerEnd).toBeLessThanOrEqual(viewport.width);
    });
  });
}
