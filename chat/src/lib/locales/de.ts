import type { TranslationKey } from './en';

export const de: Record<TranslationKey, string> = {
  'common.back': 'Zurück',
  'common.cancel': 'Abbrechen',
  'common.closePreview': 'Vorschau schließen',
  'common.dismiss': 'Schließen',
  'common.loading': 'Wird geladen ...',
  'common.verified': 'Verifiziert',
  'layout.description':
    'Privatemode Chat ist deine vertrauliche KI-Chat-App für sensible Gespräche. Nutze führende KI-Modelle und schütze dabei deine Daten.',
  'layout.skipToContent': 'Zum Hauptinhalt springen',
  'layout.closeSidebar': 'Seitenleiste schließen',
  'layout.openSidebar': 'Öffne die Seitenleiste',
  'layout.limitedMode': 'Du verwendest Privatemode im eingeschränkten Modus.',
  'layout.createApiKey': 'Web-App-API-Schlüssel erstellen',
  'layout.organizationFullAccess':
    'in deiner Organisation, um vollen Zugriff zu erhalten.',
  'layout.signIn': 'API-Schlüssel hinzufügen',
  'layout.forFullAccess': 'für vollen Zugriff.',
  'connection.verifying': 'Sichere Verbindung wird überprüft ...',
  'connection.slow':
    'Dies dauert länger als gewöhnlich - deine Verbindung ist möglicherweise langsam.',
  'connection.failed':
    'Sichere Verbindung konnte nicht hergestellt werden: {error}',
  'connection.verificationFailed': 'Überprüfung fehlgeschlagen',
  'sidebar.label': 'Seitenleiste',
  'sidebar.expand': 'Seitenleiste ausklappen',
  'sidebar.collapse': 'Seitenleiste einklappen',
  'sidebar.newChat': 'Neuer Chat',
  'sidebar.today': 'Heute',
  'sidebar.yesterday': 'Gestern',
  'sidebar.lastSevenDays': 'Letzte 7 Tage',
  'sidebar.older': 'Älter',
  'sidebar.deleteConfirm': 'Möchtest du diesen Chat wirklich löschen?',
  'sidebar.chatName': 'Chatname',
  'sidebar.renameChat': 'Chat umbenennen',
  'sidebar.deleteChat': 'Chat löschen',
  'sidebar.connectionFailed': 'Verbindung fehlgeschlagen',
  'sidebar.connecting': 'Verbindung wird hergestellt ...',
  'sidebar.sessionSecure': 'Deine Sitzung ist sicher',
  'sidebar.settings': 'Einstellungen',
  'sidebar.howItWorks': 'Wie funktioniert es?',
  'sidebar.support': 'Support erhalten',
  'sidebar.accountMenu': 'Kontomenü',
  'sidebar.usage': 'Nutzung',
  'sidebar.billing': 'Abrechnung',
  'sidebar.signOut': 'API-Schlüssel entfernen',
  'sidebar.apiKey': 'API-Schlüssel',
  'settings.title': 'Einstellungen',
  'settings.appearance': 'Darstellung',
  'settings.appearanceDescription': 'Wähle dein bevorzugtes Farbschema',
  'settings.themeSystem': 'System',
  'settings.themeLight': 'Hell',
  'settings.themeDark': 'Dunkel',
  'settings.language': 'Sprache',
  'settings.languageDescription': 'Wähle die Sprache der App',
  'settings.languageSystem': 'Systemstandard',
  'settings.languageEnglish': 'Englisch',
  'settings.languageGerman': 'Deutsch',
  'settings.audioTranscription': 'Audiotranskription',
  'settings.audioDescription':
    'Wähle das Speech-to-Text-Modell für Sprachaufnahmen und Audio-Uploads',
  'settings.transcriptionLoading': 'Transkriptionsmodelle werden noch geladen.',
  'settings.transcriptionLoadFailed':
    'Transkriptionsmodelle konnten nicht geladen werden: {error}',
  'settings.noTranscriptionModel':
    'Derzeit ist kein Transkriptionsmodell verfügbar.',
  'settings.apiKey': 'API-Schlüssel',
  'settings.apiKeyDescription':
    'Dein Privatemode-API-Schlüssel wird nur in diesem Browser gespeichert und mit jeder Anfrage an Privatemode gesendet.',
  'settings.apiKeyCreate':
    'Erstelle einen API-Schlüssel im Privatemode-Portal',
  'settings.apiKeyPlaceholder': 'API-Schlüssel einfügen',
  'settings.save': 'Speichern',
  'settings.apiKeyActive':
    'Der API-Schlüssel mit der Endung {suffix} ist aktiv.',
  'settings.apiKeyRemove': 'API-Schlüssel entfernen',
  'settings.webSearch': 'Websuche',
  'settings.webSearchDescription':
    'Sind ein API-Schlüssel und dieses Token gespeichert, kann das Modell im Web suchen und Seiten lesen. Jeder Aufruf wartet auf deine Freigabe, ausser sein Chat erlaubt Webzugriffe ohne Nachfrage: mit dem Globus-Knopf oder von Beginn an mit der Option unten. Jede Suchanfrage und jede Seitenadresse geht im Klartext von diesem Browser an {host} und von dort an Suchmaschinen und Websites. Das Zugriffstoken von {host} wird nur in diesem Browser gespeichert.',
  'settings.webSearchToken': 'Zugriffstoken der Suche',
  'settings.webSearchTokenPlaceholder': 'Zugriffstoken einfügen',
  'settings.webSearchTokenActive':
    'Ein Zugriffstoken ist in diesem Browser gespeichert.',
  'settings.webSearchTokenRemove': 'Zugriffstoken entfernen',
  'settings.webAccessInNewChats':
    'Websuchen und Seitenaufrufe in neuen Chats. Bestehende Chats behalten ihre Einstellung, und ein abgezweigter Chat übernimmt die Einstellung seines Ursprungs; der Globus-Knopf in einem Chat ändert sie für diesen Chat.',
  'settings.webAccessInNewChatsAsk': 'Vor jedem Aufruf nachfragen',
  'settings.webAccessInNewChatsAllow': 'Immer erlauben',
  'settings.invite': 'Einladungslink',
  'settings.inviteDescription':
    'Erstelle einen Link, der einen API-Schlüssel und das Zugriffstoken der Suche im Browser speichert, der ihn öffnet. Die Schlüssel stehen nach dem # des Links, den Browser nicht an diesen Server senden. Wer den Link hat, kann sie nutzen; sende ihn deshalb über einen privaten Kanal. Erstelle für jede Person einen eigenen API-Schlüssel: Anfragen mit demselben Schlüssel nutzen denselben Prompt-Cache.',
  'settings.inviteApiKey': 'API-Schlüssel für den Einladungslink',
  'settings.inviteApiKeyPlaceholder':
    'API-Schlüssel einfügen, den du für diese Person erstellt hast',
  'settings.inviteSearchToken': 'Zugriffstoken der Suche für den Einladungslink',
  'settings.inviteCopy': 'Einladungslink kopieren',
  'settings.inviteCopied': 'Einladungslink kopiert.',
  'settings.inviteCopyFailed': 'Der Einladungslink konnte nicht kopiert werden.',
  'invite.saved': 'Die Schlüssel aus dem Link sind in diesem Browser gespeichert.',
  'invite.replace':
    'Dieser Link ersetzt den API-Schlüssel oder das Zugriffstoken der Suche, die in diesem Browser gespeichert sind. Ersetzen?',
  'settings.dangerZone': 'Gefahrenzone',
  'settings.dangerDescription': 'Alle Unterhaltungen dauerhaft löschen',
  'settings.deleteAllChats': 'Alle Chats löschen',
  'settings.deleteAllConfirm':
    'Bist du sicher? Diese Aktion kann nicht rückgängig gemacht werden.',
  'settings.yesDeleteAll': 'Ja, alle löschen',
  'security.title': 'Sicherheit',
  'security.sessionSecure': 'Deine Sitzung ist sicher',
  'security.sessionDescription':
    'Deine Verbindung zu Privatemode ist durch Confidential-Computing-Technologie geschützt.',
  'security.remoteAttestation': 'Remote-Attestierung',
  'security.remoteAttestationDescription':
    'Vor dem Verbindungsaufbau wird die Sicherheit der Privatemode-Bereitstellung kryptografisch überprüft. Dies beweist, dass alle Komponenten der Bereitstellung ausschließlich den erwarteten Code ausführen.',
  'security.manifestHash': 'Manifest-Hash (SHA-256)',
  'security.reproduceHash': 'So kannst du diesen Hash reproduzieren',
  'security.reproducibleSoftware': 'Reproduzierbare Software',
  'security.reproducibleSoftwareDescription':
    'Der anfängliche Speicherinhalt jeder virtuellen Maschine, auf der die Workloads laufen, wird vor dem Verbindungsaufbau kryptografisch überprüft. Dies beweist, dass die Maschinen nicht manipuliert wurden.',
  'security.trustedMeasurement': 'Vertrauenswürdiger Messwert',
  'security.hardwareBased': 'Hardwarebasierte Sicherheit',
  'security.hardwareDescription':
    'Beim Verbindungsaufbau mit Privatemode überprüft die App, ob alle Hardwarekomponenten auf dem neuesten Stand und die aktuellen Sicherheitsupdates vorhanden sind. Unten siehst du die von Privatemode akzeptierten Mindestversionen der einzelnen Systemkomponenten der Chips.',
  'security.productLine': 'Produktlinie',
  'security.bootloader': 'Bootloader',
  'security.microcode': 'Mikrocode',
  'security.learnMore': 'Mehr darüber, wie Privatemode deine Daten schützt',
  'chat.noChatTitle': 'Kein Chat ausgewählt',
  'chat.noChatSubtitle': 'Starte eine neue Unterhaltung',
  'chat.emptyTitle': 'Unterhaltung starten',
  'chat.emptySubtitle': 'Sende eine Nachricht, um den Chat zu beginnen',
  'chat.error': 'Fehler',
  'chat.generatingResponse': 'Antwort wird erstellt',
  'chat.copyMessage': 'Nachricht kopieren',
  'chat.branchFromHere': 'Ab hier abzweigen',
  'chat.thinking': 'Denkt nach',
  'chat.thoughtFor': '{duration} nachgedacht',
  'chat.second': '{count} Sekunde',
  'chat.seconds': '{count} Sekunden',
  'chat.thinkingToggle':
    '(Erweiterten) Denkmodus {action}. Dadurch kann das Modell die Anfrage vor der Antwort gründlicher durchdenken',
  'chat.enable': 'aktivieren',
  'chat.disable': 'deaktivieren',
  'chat.webAccessAsk':
    'Websuchen und Seitenaufrufe warten in diesem Chat auf deine Freigabe. Immer erlauben',
  'chat.webAccessAllowed':
    'Websuchen und Seitenaufrufe laufen in diesem Chat ohne Nachfrage. Vor jedem Aufruf nachfragen',
  'webSearch.systemPrompt':
    'Du kannst mit searxng_web_search im Web suchen und mit web_url_read Webseiten lesen. Nutze sie, wenn die Anfrage aktuelle oder externe Informationen braucht, und nenne die URLs, die du verwendet hast. Der Benutzer kann einen Aufruf ablehnen. Heute ist der {date}.',
  'webSearch.steps': 'Webzugriffe',
  'webSearch.search': 'Suche',
  'webSearch.read': 'Seite lesen',
  'webSearch.timeRange': 'Zeitraum: {value}',
  'webSearch.day': 'letzter Tag',
  'webSearch.week': 'letzte Woche',
  'webSearch.month': 'letzter Monat',
  'webSearch.year': 'letztes Jahr',
  'webSearch.language': 'Sprache: {value}',
  'webSearch.pending': 'Wartet auf deine Freigabe',
  'webSearch.running': 'Läuft',
  'webSearch.done': 'Erledigt',
  'webSearch.declined': 'Übersprungen',
  'webSearch.failed': 'Fehlgeschlagen',
  'webSearch.approve': 'Freigeben',
  'webSearch.approveAll': 'In diesem Chat immer erlauben',
  'webSearch.skip': 'Ohne Suche antworten',
  'chat.modelUnavailable':
    'Das in diesem Chat verwendete Modell ({model}) ist nicht mehr verfügbar.',
  'chat.unusable':
    'Dieser Chat kann aufgrund eines Fehlers nicht mehr verwendet werden.',
  'chat.startNew': 'Neuen Chat starten',
  'chat.or': 'oder',
  'chat.branchLast': 'von der letzten Nachricht abzweigen',
  'chat.toContinue': 'um fortzufahren.',
  'chat.messageInput': 'Nachrichteneingabe',
  'chat.typeMessage': 'Nachricht eingeben ...',
  'chat.typeMessageLabel': 'Nachricht eingeben',
  'chat.anonymousCharacters': '{count}/{max} Zeichen im Gespräch',
  'chat.signInMore':
    'Für längere Chats und Uploads einen API-Schlüssel hinzufügen',
  'chat.signInContinue':
    'Einen API-Schlüssel hinzufügen, um diesen Chat fortzusetzen',
  'chat.signInUploads':
    'Einen API-Schlüssel hinzufügen, um Dokumente, Bilder oder Audio hochzuladen',
  'chat.attachFiles': 'Dateien anhängen',
  'chat.guestMode': 'Gast-Chat',
  'chat.guestIncludesReplies':
    'Zählt deine Nachrichten und die Antworten der KI.',
  'chat.guestLimitReached': 'Gesprächslimit erreicht',
  'chat.guestAttachments': 'Anhänge erfordern einen API-Schlüssel',
  'chat.uploading': 'Wird hochgeladen ...',
  'chat.uploadingDocuments': 'Dokumente werden hochgeladen ...',
  'chat.cannotAttachFilesGenerating':
    'Während der Antworterstellung können keine Dateien angehängt werden',
  'chat.noFileUploadSupport':
    'Das ausgewählte Modell unterstützt keine Datei-Uploads',
  'chat.recordVoice': 'Sprachaufnahme starten',
  'chat.stopRecording': 'Aufnahme beenden',
  'chat.stopRecordingFirst': 'Beende zuerst die Aufnahme',
  'chat.recordingDiscarded': 'Die Sprachaufnahme wurde verworfen.',
  'chat.recordingFailed': '{name} ist noch nicht angehängt.',
  'chat.retryTranscription': 'Erneut versuchen',
  'chat.discardRecording': 'Verwerfen',
  'chat.cannotTakePhotosGenerating':
    'Während der Antworterstellung können keine Fotos aufgenommen werden',
  'chat.noImageSupport': 'Das ausgewählte Modell unterstützt keine Bilder',
  'chat.takePhoto': 'Foto aufnehmen',
  'chat.photoNeedsVision':
    '{model} kann keine Bilder lesen. Fotos funktionieren in Chats mit {models}.',
  'chat.uploadingAudio': 'Audio wird hochgeladen ...',
  'chat.cannotRecordGenerating':
    'Während der Antworterstellung kann nicht aufgenommen werden',
  'chat.noTranscriptionModel': 'Kein Transkriptionsmodell ist verfügbar',
  'chat.transcriptionModelsLoading':
    'Transkriptionsmodelle werden noch geladen',
  'chat.stopGenerating': 'Antworterstellung stoppen',
  'chat.tokenLimit': 'Die Nachricht würde das Token-Limit überschreiten',
  'chat.sendMessage': 'Nachricht senden',
  'chat.dropFile': 'Datei hier ablegen, um sie anzuhängen',
  'chat.loadingImage': 'Wird geladen ...',
  'chat.words': '{current} / {maximum} Wörter\n{remaining} verbleibend',
  'chat.previewTranscription': 'Transkription für {name} anzeigen',
  'chat.removeFile': 'Datei entfernen',
  'chat.removeNamed': '{name} entfernen',
  'chat.previewImage': 'Vorschau für {name}',
  'chat.removeImage': 'Bild entfernen',
  'chat.copyTranscription': 'Transkription kopieren',
  'chat.copiedTranscription': 'Transkription kopiert',
  'model.locked':
    'Das Modell kann nur vor der ersten Nachricht eines Chats geändert werden. Starte einen neuen Chat, um ein anderes Modell auszuwählen.',
  'model.select': 'Modell auswählen',
  'model.loading': 'Modelle werden geladen ...',
  'model.none': 'Keine Modelle verfügbar',
  'model.loadFailed': 'Modelle konnten nicht geladen werden',
  'model.gptOssSubtitle':
    'Ein schnelles Modell von OpenAI mit guten Textfähigkeiten',
  'model.glmSubtitle':
    'Unser größtes Modell für deine anspruchsvollsten Aufgaben',
  'model.glmFlashSubtitle':
    'Ein schnelles Modell, das starke Allround-Fähigkeiten mit Bilderkennung kombiniert',
  'error.authSuffix':
    'Dein API-Schlüssel ist möglicherweise ungültig oder abgelaufen.',
  'error.updateApiKey': 'API-Schlüssel aktualisieren',
  'error.readImage': 'Bild konnte nicht gelesen werden: {name}.',
  'error.pastedImage': 'eingefügtes Bild',
  'error.connecting':
    'Privatemode verbindet sich noch. Bitte versuche es erneut.',
  'error.transcriptionLoading':
    'Transkriptionsmodelle werden noch geladen. Bitte versuche es gleich erneut.',
  'error.noTranscriptionModel': 'Kein Transkriptionsmodell ist verfügbar.',
  'error.uploadAudio': 'Audio konnte nicht hochgeladen werden: {error}.',
  'error.recordVoice': 'Aufnahme fehlgeschlagen: {error}.',
  'error.microphoneNotGranted':
    'Der Zugriff auf das Mikrofon wurde nicht erlaubt. Ist er blockiert, erlaube ihn für diese Website in den Website-Einstellungen des Browsers und für den Browser in den Datenschutzeinstellungen des Geräts.',
  'error.microphoneMissing': 'Es wurde kein Mikrofon gefunden.',
  'error.uploadFile': 'Datei konnte nicht hochgeladen werden: {error}.',
  'error.unknown': 'Unbekannter Fehler',
  'error.chatNotFound': 'Chat nicht gefunden',
  'error.apiKeyInvalidMarkdown':
    'Dein API-Schlüssel ist möglicherweise ungültig oder abgelaufen. Du kannst versuchen, [deinen API-Schlüssel zu aktualisieren](/settings).',
  'error.audioTooLarge':
    '{name} überschreitet das Upload-Limit von 50 MB für Audio',
  'error.noTranscription':
    'Für {name} konnte keine Transkription erstellt werden',
  'error.unsupportedImages':
    'Das ausgewählte Modell unterstützt keine Bildeingaben. Wähle ein vision-fähiges Modell aus, um Bilder anzuhängen.',
  'storage.newChat': 'Neuer Chat',
  'storage.full':
    'Der Speicher für den Chatverlauf ist voll. Lösche einige Chats, um Speicherplatz freizugeben.',
};
