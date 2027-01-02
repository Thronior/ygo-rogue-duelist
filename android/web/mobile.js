// Before anything: window.localStorage never reads as null (storage-guard.js, Discord Dec 9).
import "./src/core/storage-guard.js";
// Then the fallbacks for built-ins old Android WebViews lack (webview-fallbacks.js), before any module uses them.
import "./src/platform/webview-fallbacks.js";
// mobile.js: the game client's main module. It owns every screen (title, character select, deck editor, routes, shop,
// duel, collection, statistics, settings, gallery, online lobbies), the duel board and its animations, sound and music,
// and the bridge to the Python backend (campaign rules run in Pyodide; the duel engine is EDOPro compiled to
// WebAssembly, wrapped by duel.js). Most other files in android/web are helpers that this file imports.
//
// Loaded by index.html as <script type="module" src="mobile.js">; no module imports it. tools/build_pwa.py and
// tools/serve_qa.py patch this file by text (the persist() save lines, the title menu's How to Play button, the
// error screen text and the line that first shows the title screen at the end of boot()): keep those snippets as they are.
//
// How it works: one set of module-level variables (py, content, state, screen, engine, snapshot ...) holds what is on
// screen. Every button carries data-do="<action>"; the click router in the big document click handler passes it to
// action(), which sends a command to Python (command() -> mobile_backend.dispatch), updates `state` and calls render().
// render() draws the current `screen` into #app; windows are the shared #modal <dialog> opened with dialog().
//
// Sections in file order (the function that starts each):
//   imports and startup flags ............ top of file; SB_MODE (Shadow Betting standalone), update notices
//   shared state and card helpers ........ esc, levelMenu, `let py, content, state, screen ...`, card, image, btn
//   toasts, saving, backend commands ..... toast, persist, command, executeCommand, modStartup, notices
//   sound and music ...................... setDuelSound, duelSound, screenMusic, track, packSound
//   cheat panel .......................... cheatVisible, openCheatPanel, cheatAct
//   pause/inspection timing, windows ..... shell, duelDelay, closeDialog, dialog, showRelicChoice, offerGoldenCards, inspect
//   screen switching, title, gallery ..... render, go, renderTitle, renderGallery
//   run start and pack opening ........... renderCharacters, beginNew, restartRun, showPacks
//   deck editor .......................... renderDraft, updateDraft, deck tap handling
//   routes and shop ...................... renderRoutes, renderShop
//   statistics, collection, settings ..... renderStats, renderCollection, renderTutorial, renderSettings
//   ending, tutorial duel, free duels .... renderEnding, startLesson, openSandbox, startSandbox
//   duel start and board ................. startDuel, showCardActions, renderDuel, zone, pile
//   duel animations ...................... playDuelCues, playDuelCue, playBoardCue, playChainCue
//   prompts and answers .................. promptMarkup, respond, scheduleAI, completeDuel, showPile
//   favourite packs ...................... favouriteCharacter, togglePackFavourite
//   click router ......................... action() and the document-level event handlers after it
//   hotkeys, right-click, back button .... escapeTarget, hotkeyScope, window.androidBack
//   startup .............................. boot()
//   online rooms and watching ............ openCollector, openTag, showTagDuel, watchPresenter, openSpectator
//   Shadow Betting and CPU viewer ........ openDuelBets, openCPU
//   pack inspection, relic bar, history .. inspectPack, relicIndicatorMarkup, renderRunHistory
//   statistics screens ................... renderCharacterStats, renderCpuStats, renderGlobalStats, renderPersonalStats
//   device link and cloud save ........... showDeviceSync, startDeviceSync, cloudSyncBeforeLoad, importSaveFile
//   controller (gamepad) support ......... padUsable, padPromptId and the pad* helpers
// Before anything else: the enabled mods are read and merged into the game's files as they load (mod-loader.js).
import {
  modsReleased,
  modsActive,
  modsInfo,
  modSave,
  uploadAllowed,
  resultsAllowed,
  refreshContentFromPython,
  startCodeMods,
  deckBuilderCode,
  routeScreenCode,
  cpuCode,
  addModProblems,
  bootFinished,
  modEvents,
  modTestScenario,
  cloudSlot,
  modAssetURL,
} from "./src/mods/mod-loader.js";
import {
  cpuAnswer,
  setCpuCodeReport,
  startCpuCode,
} from "./src/mods/mod-cpu-code.js";
// Full-screen pages and duels for code mods (mod-pages.js, user 2026-12-11).
import {
  registerPage,
  openPage,
  currentPage,
  drawPage,
  duelSetup,
  duelResult,
} from "./src/mods/mod-pages.js";
import {
  setRouteScreenHost,
  startRouteScreenMods,
  drawRouteAddons,
  routeChooseAllowed,
  hasRouteAddons,
  hasRouteChooseHooks,
} from "./src/mods/mod-opponent-select.js";
import {
  deckBarHost,
  deckBarBoxes,
  deckBarClear,
  deckBarClearSearch,
  deckBarInRow,
  deckBarSearch,
  deckBarFiltered,
  deckPaneClear,
  deckQuickTypes,
} from "./src/deck/deck-bar.js";
import {
  setDeckBuilderHost,
  startDeckBuilderMods,
  isModDeckKey,
  modDeckTabList,
  modDeckTabs,
  modDeckSorts,
  modDeckButtons,
  modDeckSections,
  drawModDeckSections,
  modDeckFilter,
  modDeckSort,
  runModDeckButton,
} from "./src/mods/mod-deck-builder.js";
import { openModManager } from "./src/mods/mod-manager.js";
import {
  easyRowMarkup,
  modeRowsMarkup,
  confirmModeRun,
  canSkipShadow,
  endlessAllowed,
  endlessLoopText,
  runModeName,
} from "./src/mods/mod-modes-ui.js";
import { startModUpdates } from "./src/mods/mod-updates.js";
// First: every request to the online servers carries the signed build ID (servers.js).
import "./src/core/servers.js";
import {
  applyDisplayOptions,
  DECK_COLUMNS_MIN,
  DECK_COLUMNS_MAX,
  DUEL_THEMES,
  isPausedLook,
  duelLookPreview,
} from "./src/ui/display-options.js";
import { pageRect, pageWidth, pageHeight, unzoom } from "./src/ui/ui-zoom.js";
import {
  typeChoicePending,
  closeStaleTypeChoice,
} from "./src/multiplayer/type-choice.js";
import {
  CARD_BACK,
  allSleeves,
  sleevePayload,
  chosenSleeve,
  chosenSleeveImage,
  sleeveCondition,
  sleeveImage,
  sleeveName,
  sleeveTier,
  sleeveUnlocked,
} from "./src/cosmetics/sleeves.js";
import {
  SLEEVE_SORTS,
  sortSleeves,
  savedSleeveSort,
  saveSleeveSort,
} from "./src/cosmetics/sleeve-sort.js";
import {
  isShiny,
  shinyFoil,
  setShinySources,
  shinyPayload,
  duelShiny,
  showShinyPopup,
} from "./src/cosmetics/shiny-cards.js";
import {
  cardStylePreview,
  refreshStyledCards,
  setupCardStyles,
  styledCardsOn,
  styledImage,
  warmStyledCards,
} from "./src/cosmetics/card-styles.js";
import {
  activeEffectsMarkup,
  changesStats,
  mergeStatSources,
} from "./src/cards/active-effects.js";
import { lastingTrapChips } from "./src/duel/lasting-traps.js";
import { openDuelCard } from "./src/campaign/duel-loading.js";
import { relicEyeIcon } from "./src/relics/relic-eye-icon.js";
import { installRelicSiteBridge } from "./src/relics/relic-site-bridge.js";
import { CREDITS_HTML } from "./src/core/credits.js";
import { replayVersion } from "./src/generated/replay-version.js";
import {
  loadEngineData,
  engineErrorText,
  isCoreCrash,
  isCoreTrap,
  dropSharedCore,
} from "./src/engine/engine.js";
import {
  setLiveRitualSummons,
  relicChoiceMarkup,
  ritualScarCount,
  unsealedArtifacts,
} from "./src/relics/feedback-ui.js";
import {
  frameLevelName,
  randomizedFirst,
  deckCardMarkup,
  modifiedCard,
  deckStats,
  attributeOrder,
  misprintNoticeLine,
  bossStatCurses,
  bossCurseNote,
  statOrder,
  deckStatsKey,
} from "./src/relics/feedback-ui.js";
import {
  iconChoices,
  iconChoiceGrid,
} from "./src/duel/type-attribute-icons.js";

import { openDeckPreview } from "./src/deck/deck-preview.js";

import { releaseEmbeddedOrientation } from "./src/platform/embedded-orientation.js";

releaseEmbeddedOrientation();

import {
  sortRelicCollection,
  isShadowRelic,
  relicEffectGroups,
  relicKinds,
} from "./src/relics/relic-collection.js";
import { nameOrder, lettersOf } from "./src/collection/letter-index.js";
import {
  letterBar,
  markLetter,
  watchLetterBar,
} from "./src/collection/letter-bar.js";
import {
  cardListMarkup,
  startCardList,
  turnPage,
} from "./src/collection/card-list.js";
import {
  PACK_KINDS,
  deckKind,
  groupedList,
  listGroups,
  packKind,
} from "./src/collection/list-groups.js";

import {
  applyCommandUpdate,
  phaseCheckpoint,
} from "./src/core/state-update.js";

import {
  deckMinimum,
  deckMinimumNotice,
  mainDeckCount,
  copyLimitText,
  copyLimit,
  fixedDeck,
  cardLimit,
  stackLimit,
  tapLimit,
  deckMaximum,
  copyLimitToast,
  banMark,
} from "./src/deck/deck-minimum.js";
import { modLockText } from "./src/mods/mod-unlocks.js";

import {
  chooseStartupPreload,
  preloadVisualPreference,
  setPreloadVisualPreference,
  assetsAreLocal,
} from "./src/core/startup-choice.js";

import { installEscapeInspection } from "./src/cards/escape-inspection.js";
import {
  chooserCancel,
  installDuelKeys,
  nextPhaseButton,
} from "./src/duel/duel-keys.js";
import * as hotkeys from "./src/ui/hotkeys.js";
import { hotkeysPane, hotkeyAction } from "./src/ui/hotkeys-ui.js";
// Dec 23c: Reset to Default per Settings tab.
import {
  resettableTab,
  withoutTabSettings,
  SETTINGS_RESET_STORAGE,
} from "./src/ui/settings-reset.js";
// UI ideas, 2026-12-25: changed settings marked, volume lines with a speaker, sizes as steps, picture tiles.
import {
  changedSettingNames,
  markChangedSettings,
  resetSettingRow,
} from "./src/ui/setting-defaults.js";
import {
  helpTile,
  replayBox,
  settingsPaneHead,
} from "./src/ui/settings-panes.js";
import {
  drawTextSize,
  sizeExampleMarkup,
  slideUiScale,
  textSizeMarkup,
  uiScaleMarkup,
} from "./src/ui/size-steps.js";
import {
  drawSoundLines,
  isSoundLine,
  lineMuted,
  muteLine,
  settleLine,
  shownLevel,
  slideLine,
  soundLineMarkup,
} from "./src/audio/sound-lines.js";
import {
  SCREEN_MUSIC,
  duelTrackRows,
  markPlaying,
  opponentMusicView,
  screenMusicView,
  showMusicWindow,
} from "./src/audio/music-picker.js";
import { installGamepad, lastPadKind } from "./src/platform/gamepad.js";
import { battlePhaseStart } from "./src/platform/pad-battle.js";

import { installHandHover } from "./src/duel/hand-hover.js";

import {
  setUISoundVolume,
  playUISound,
  stopUISounds,
  playRerollSound,
} from "./src/audio/ui-sounds.js";

import { installMouseDetails } from "./src/cards/mouse-details.js";

import {
  preloadStartupAssets,
  assetURL,
  originalAssetPath,
} from "./src/core/startup-assets.js";

import {
  deckRewardMarkup,
  mountDeckRewards,
} from "./src/rewards/engine-rewards.js?v=reward-persistent-1";

import {
  preloadAllBackgrounds,
  preloadBackground,
  backgroundSpec,
} from "./src/core/background-assets.js";

import { renderDuelDOM, clearDuelDOM } from "./src/duel/duel-dom.js";
import { enemyHandAttrs, syncEnemyHand } from "./src/duel/enemy-hand.js";

import { installVectorBackgrounds } from "./src/cosmetics/vector-backgrounds.js";
import { installAmbientClock } from "./src/audio/ambient-clock.js";

import { play3DToss, tossPair, diceOwners } from "./src/duel/toss-3d.js";
import { discardShare, summonShare } from "./src/duel/summon-pace.js";
import {
  playWheelSpin,
  coinCallLabel,
  isCoinCall,
} from "./src/duel/time-wizard-wheel.js";

import {
  deviceBackup,
  validateRecovery,
  restoreRecovery,
  recoveryFromFile,
  noteLocalSave,
  storeWithRoom,
} from "./src/platform/device-backup.js";
import { createStorageWatch } from "./src/core/storage-watch.js";
import { readSaveFiles } from "./src/core/save-files.js";
import {
  createSingleInstance,
  showSupersededNotice,
} from "./src/core/single-instance.js"; // Dec 24
import {
  keepDamagedCopy,
  damagedCopies,
  damagedCopyKept,
  downloadText,
  saveRescueMarkup,
} from "./src/core/save-rescue.js"; // Dec 23b
import {
  startRunPlaytime,
  runPlayId,
  pendingRunSeconds,
  clearRunSeconds,
} from "./src/campaign/run-playtime.js";
// Shadow Betting's standalone app and site run this game in Shadow Betting mode (user, 2026-11-30 hotfix): straight into the
// minigame, no main menu; Destiny Duels and the secret Free Duels use the game's own duel screen (idle-bets-standalone.js).
import {
  isStandalone,
  standaloneOptions,
} from "./src/idle-bets/idle-bets-standalone.js";
const SB_MODE = isStandalone();
import {
  cloudSettingsMarkup,
  cloudCodeMarkup,
  cloudRestoreMarkup,
  cloudFoundMarkup,
  cloudStatusMarkup,
  cloudFirstBootMarkup,
  cloudSyncMarkup,
  copyCloudCode,
  saveCloudCode,
} from "./src/platform/cloud-save-ui.js";

import {
  characterEntrance,
  cancelCharacterEntrance,
} from "./src/campaign/character-entrance.js";

import {
  decorateEffectTargets,
  pulseRelic,
  relicAskArt,
  negateCard,
  deckReadyFeedback,
  cardPlace,
  sumMaterialsText,
  forcedSourceArt,
} from "./src/duel/selection-feedback.js";
import { compactLifeBursts } from "./src/duel/lp-cue-burst.js";
import { attacksSpent } from "./src/duel/phase-hint.js";

import {
  configureCounterAudio,
  stopCounterAudio,
  purchaseCoins,
  stopPurchaseCoins,
} from "./src/audio/counter-audio.js";

import { remindReplayUpload } from "./src/replays/replay-upload-reminder.js";

import {
  polishDuel,
  polishShop,
  duelFinish,
} from "./src/duel/presentation-polish.js";
import { coinLabel } from "./src/shop/coin-label.js";
import * as juice from "./src/duel/juice.js";
import { installRerollTapLock } from "./src/shop/reroll-tap-lock.js";
installRerollTapLock();
import * as keeperTalk from "./src/shop/shopkeeper-talk.js";
import {
  opponentScene,
  duelScenes,
  duelBackgroundOf,
} from "./src/cosmetics/opponent-backgrounds.js";
import { ownedBadge } from "./src/shop/shop-badges.js";
import { xrayButton, xrayContents } from "./src/shop/xray-glasses.js";

import {
  showShadowVictory,
  clearShadowVictory,
  shadowVictoryMarkup,
  SHADOW_VICTORY_LEVEL,
  unlockSparkles,
} from "./src/duel/shadow-victory.js";
import {
  mountRunCard,
  copyRunCard,
  saveRunCard,
  runCardName,
  runCardDeckButton,
  offerRunCardDeck,
  toggleRunCardDeck,
} from "./src/campaign/run-card.js";
import { newRecordsMarkup, runAgainMarkup } from "./src/campaign/run-end.js";
import { fitButtonLabels } from "./src/shop/label-fit.js";
import { bountyBanner } from "./src/campaign/bounty-banner.js";
import {
  activationBlock,
  attackBlock,
  SET_TURN_TEXT,
  ATTACK_BLOCK_TEXT,
} from "./src/duel/activation-reasons.js";
import {
  explainOnlineError,
  explainNetworkError,
} from "./src/multiplayer/online-status.js";
import {
  draftResults,
  draftTotalsMarkup,
  fetchDraftStats,
} from "./src/draft/draft-stats.js";
import { mountRunProgress } from "./src/campaign/run-progress.js";
import { runSlotsMarkup } from "./src/campaign/run-slots.js";
import {
  ROSTER_EMPTY,
  applyRosterFilter,
  duelistStanding,
  hasModDuelists,
  rosterFilterMarkup,
  searchRosterDuelists,
} from "./src/campaign/roster-filter.js";
// A mod's run timeline (timeline.json, run_timeline.py): the run's length, bosses, duel names and closed shops.
import {
  runLength,
  isBossRound,
  duelName,
  shopOpen,
} from "./src/campaign/run-shape.js";
import { coinScorecardMarkup } from "./src/shop/coin-scorecard.js";
// Copycat Mirror's relic for the next Duel (relics_dec10_b, user Dec 11).
import {
  pendingCopycatChoice,
  copycatChoiceMarkup,
} from "./src/relics/copycat-mirror-ui.js";
import {
  pendingRelicChoice,
  pendingCardChoice,
  relicOfferMarkup,
  weightPickMarkup,
  cardPick,
  cardPickMarkup,
  cardPickChosen,
  cardPickMatches,
  namePick,
  namePickMarkup,
  namePickResults,
  ownedRelicStrip,
  showOwnedRelic,
} from "./src/relics/choice-relics-ui.js";
import { addChoicePeek, closeChoicePeek } from "./src/relics/choice-peek.js";
// Reprint Order and Corrupted Ink (relics_dec27, 2026-12-27).
import {
  REPRINT_KIND,
  reprintChoiceMarkup,
  reprintResultMarkup,
  inkNoticeMarkup,
} from "./src/relics/reprint-order-ui.js";
import { cpuAnswers, cpuPlaysForYou } from "./src/relics/puzzlebox.js";
import {
  autobattleAllowed,
  autobattleButton,
  autoplayButton,
  updateAutobattleButton,
} from "./src/duel/autobattle.js";

import { DraftUI } from "./src/draft/draft-ui.js";
import {
  setOnlineResultSink,
  onlineRecordMarkup,
} from "./src/multiplayer/online-record.js";
import { setDraftRatingSource } from "./src/draft/draft-rating.js";

import {
  openEmotePicker,
  showDuelEmote,
  clearDuelEmotes,
  setEmoteVolumeReader,
  positionDuelEmotes,
  showSpeechBubble,
} from "./src/duel/duel-emotes.js";
import {
  setupModUI,
  observe as observeModEvents,
  openModMenu,
  isModMenuAction,
  noteModCommand,
  modDuelEvent,
  afterTimelineStops,
} from "./src/mods/mod-events.js";
import {
  modTrackPath,
  modDuelMusic,
  modDuelStartLine,
  modDuelEndLine,
  modMonsterMusic,
  modMonsterMusicOn,
  modSummonTheme,
} from "./src/mods/mod-cosmetics-ui.js";

import {
  rewardMarkup,
  mountRewardSlots,
} from "./src/rewards/reward-slots.js?v=reward-persistent-1";
import { spinToWinMarkup, playSpinToWin } from "./src/rewards/spin-to-win.js";
import { disposedCardsNotice } from "./src/rewards/disposed-cards.js";

import { wakeActGlowBlink } from "./src/duel/act-glow-blink.js";

import { duelLogMarkup } from "./src/duel/duel-log-ui.js";
import { duelOptionsMarkup, surrenderMarkup } from "./src/duel/duel-options.js";
import { lowerHandCard, raiseHandCard } from "./src/duel/hand-raise.js";
import {
  lockReactionControls,
  placeReactionControls,
} from "./src/duel/reaction-controls.js";
import { noteMarkup, reactionPrompt } from "./src/duel/reaction-prompt.js";
import { pickHeadingMarkup, pickTitle } from "./src/duel/pick-heading.js";
import {
  pickRevealedCard,
  revealedCardsMarkup,
} from "./src/duel/revealed-cards.js";
import {
  chosenFlagKind,
  flagDescription,
  flagWindowMarkup,
  toggleFlagKind,
} from "./src/replays/flag-window.js";

import { equippedTarget } from "./src/duel/equip-target.js";

import {
  rememberedLevel,
  hasReliclessClear,
  hasEasyClear,
  alternateUnlocked,
  sharedStart,
  sharedBeaten,
  unlockedLevel,
} from "./src/campaign/difficulty-preference.js";
import {
  loadoutCharacter,
  loadoutUnlocked,
  loadoutSelector,
  randomDuelist,
} from "./src/campaign/loadouts.js";

import {
  encounterCard,
  encounterPortrait,
  swordsIcon,
  bossBanner,
  bossControls,
  bossRerollPrice,
  playEncounterReveal,
  playPortraitReveal,
  hasSpyglass,
} from "./src/campaign/encounter-reveal.js";
import {
  acceptReveal,
  askReveal,
  closeRevealQuestion,
  redrawTile,
  revealAsked,
} from "./src/campaign/reveal-question.js";

import { playLegendarySummon } from "./src/duel/legendary-summon.js";
import { warmCutOuts } from "./src/duel/cut-in-art.js";
import { attackSlash } from "./src/duel/battle-slash.js";
import { drawFlip } from "./src/duel/draw-flip.js";
import { flyAcross, flyPurchases, tappedCard } from "./src/deck/card-flight.js";
import { mountCardLoading } from "./src/cards/card-loading.js";
import { mountNextDuelShine } from "./src/shop/next-duel-shine.js";
import { withHexagonCurtain } from "./src/ui/hexagon-curtain.js";

import { DeviceSync } from "./src/platform/device-sync.js";
import { linkDevicesMarkup } from "./src/platform/device-sync-ui.js";
import { backUpNow } from "./src/platform/cloud-backup-now.js";
import { quotaPausedUntil } from "./src/core/quota-pause.js";
// Cloud save that cannot upload says so on the main menu (Discord, 2026-11-16: a player on a browser that clears its data
// lost hours of progress while the servers were at their daily limit).
// Windows app (user, 2026-11-19): launchers from before the self-updater (no ShadowDesktop.launcherBuild) can't install
// launcher fixes such as the save-folder fallback. They block outside links, so the notice copies the installer link.
const WINDOWS_SETUP_URL =
  "https://github.com/Thronior/ygo-rogue-duelist/releases/latest/download/YGO-Rogue-Windows-Setup.exe";
let launcherNoticeClosed = false;
// Main-menu notice for old Windows launchers that cannot update themselves; returns '' on every other platform.
function launcherNotice() {
  const desktop = window.ShadowDesktop;
  if (!desktop || "launcherBuild" in desktop || launcherNoticeClosed) return "";
  return `<div class="launcher-notice" role="status"><b>New Windows app available</b><span>Download the installer again and run it. Your saves are kept, and from then on the app updates itself.</span><input class="launcher-link" readonly value="${WINDOWS_SETUP_URL}" aria-label="Download link"><span class="launcher-actions">${btn("Copy download link", "launcher-copy")}${btn("Later", "launcher-later")}</span><small class="launcher-status"></small></div>`;
}
// Small main-menu line shown when cloud backup is paused (server quota) or failed; '' when all is fine.
function cloudSaveNotice() {
  try {
    if (!deviceBackup.isEnabled()) return "";
    const paused = quotaPausedUntil("backup"),
      error = deviceBackup.status().error;
    if (!paused && !error) return "";
    return `<small class="cloud-save-notice" role="status">${esc(paused ? "Cloud save is paused: the online servers are at today's limit. Your progress is saved on this device only for now." : "Cloud save could not upload. Your progress is saved on this device; it will retry.")}</small>`;
  } catch {
    return "";
  }
}

import {
  checkAndroidUpdate,
  startupAndroidUpdate,
} from "./src/platform/android-update.js";
// The update window follows the game's language; Chinese also downloads through GitHub mirrors first (Discord, 2026-11-21).
const updateLanguage = () => savedLanguage() || browserLanguage();
// Opens the Android app's update window through the native bridge (the newer call also passes the language).
function openAndroidUpdate() {
  const native = window.ShadowNative;
  if (native.openUpdateIn) native.openUpdateIn(updateLanguage());
  else native.openUpdate();
}

import { showNetStatus, hideNetStatus } from "./src/multiplayer/net-status.js";
import {
  decorateShop,
  modShopItem,
  modShopInfo,
} from "./src/mods/mod-shop-ui.js";
import {
  collectorResponseOverlay,
  automaticChainResponse,
  chainWindowAllowed,
  liveCardFacts,
  waitForTossStart,
  mandatoryChainResponse,
  forcedCancelResponse,
  revealInPick,
  relicTriggerIndex,
  questionHidesGrave,
} from "./src/duel/duel-presentation.js";
import { smartContext, relicTableKinds } from "./src/ai/smart_policy.js";

import { playlists, duelTheme } from "./src/audio/music-config.js";

import {
  allCardsPackDescription,
  formatPackChance,
  sortPackCards,
  filterPackEntries,
  rarestPackCards,
  packSearchInput,
  watchPackSearch,
  PACK_SEARCH_MS,
} from "./src/packs/pack-inspection.js";

import {
  balancedVolume,
  resumeBalancedAudio,
  preloadSoundEffects,
  setMasterVolume,
  setAudioSilent,
} from "./src/audio/audio-balance.js";

import { searches as deckSearches } from "./src/cards/card-search.js";
import { soleFilter } from "./src/deck/deck-filters.js";
import { searchMarks } from "./src/cards/card-search.js";
// ★ in the solo deck editor's search window keeps cards marked Yes in this run (user, 2026-11-20).
searchMarks("draft", () => state.run);
import {
  cardTextHtml,
  linkSearch,
  packSummaryHtml,
  packDetailsHtml,
  translateWith,
} from "./src/cards/card-links.js";
import { packDescription } from "./src/packs/pack-descriptions.js";
import {
  packSummaryParts,
  packTermCounts,
  packTermMatcher,
  packFilterOptions,
  packFilterCount,
  parsePackFilter,
} from "./src/packs/pack-summary.js";
import { pagedGrid, redrawKeepingImages } from "./src/deck/deck-paging.js";
import { autoMore } from "./src/ui/auto-more.js";
import { holdButton, installHoldButtons } from "./src/ui/hold-button.js";
import { jumpBar, watchJumpBar } from "./src/ui/jump-bar.js";
import { languageListMarkup } from "./src/ui/language-list.js";
import {
  MARKS,
  cardMark,
  nextMark,
  cardMarkVersion,
  markTile,
  paintMarks,
  onMarkTap,
  yesMarksFirst,
} from "./src/cards/card-marks.js";
import {
  characterSettings,
  setSavedMark,
  setKeepRunMarks,
  setSharedMarks,
  keepsRunMarks,
  SHARED_MARKS,
  SHARED_MARKS_LABEL,
  SHARED_MARKS_NOTE,
  setPerLoadout,
  marksKey,
  marksBar,
  MARKS_KEY,
  clearSavedMarks,
  characterPane,
  editorCards,
  editorGrid,
  editorMarkup,
  packSources,
  packCards,
  packsFor,
  setPackFavourite,
  clearPackFavourites,
  allFavouritePacks,
  everyonesFavouritePacks,
  favouriteCharacters,
  migrateFavouritePacks,
} from "./src/campaign/character-settings.js";
import {
  refreshFavouritePacksRow,
  togglePackPicker,
} from "./src/campaign/favourite-packs-row.js";
import {
  openPatchNotes,
  maybeShowNewPatchNotes,
} from "./src/core/patch-notes.js";
import { initSurvey150k } from "./src/survey/survey-150k.js";
import { initResults150k } from "./src/survey/survey-150k-results.js";
import { resetPageZoom } from "./src/platform/page-zoom.js";
import {
  savedDeckSort,
  savedDeckStatus,
  rememberDeckSort,
  DEFAULT_DECK_SORT,
  DEFAULT_DECK_STATUS,
} from "./src/deck/deck-sort-preference.js";

import { rankFor, isRandomId } from "./src/collector/collector-rules.js";

import { CollectorUI } from "./src/collector/collector-ui.js";
import {
  syncOnlineChat,
  chatDuelButton,
  configureChat,
  setChatPlace,
} from "./src/multiplayer/online-chat.js";
import { chatReportRecord } from "./src/multiplayer/chat-core.js";
// Online chat (2026-11-30): the "Online chat" setting, the arrival sound, and reports through the behaviour-flag channel.
configureChat({
  enabled: () => state?.settings?.onlineChat !== false,
  sound: () => playUISound("shop-select"),
  report: async (payload) => {
    const { record, description } = chatReportRecord(replayVersion);
    return uploadBehaviour(captureBehaviour(record, payload), description);
  },
});

import {
  COLLECTOR_MENU_CARD,
  COLLECTOR_SEASON_OPEN,
  SEASON_CLOSED_TEXT,
} from "./src/collector/collector-roster.js";

import {
  collectorIntroduction,
  collectorIntroductionMarkup,
} from "./src/collector/collector-introduction.js";

import { shopRerollPrice } from "./src/packs/experience-ui.js";

import { mountMenuMotion } from "./src/ui/menu-motion.js?v=online-wrap-duplicate-2";
import { mountMenuFeel } from "./src/ui/menu-feel.js";

import {
  playEffectFeedback,
  removalKind,
  playRemovalFeedback,
} from "./src/duel/effect-feedback.js";

import {
  motionPreferences,
  newEffectsOn,
  wallMs,
  attributeColor,
  activationColor,
  cardFlight,
  landingPulse,
  summonImpact,
  flipCard,
  attackStrike,
  shake,
  lifeImpact,
  showChainLink,
  revealChainLinks,
  resolveChainLink,
  clearChainLinks,
  negationSlash,
  shufflePile,
  phaseGlint,
  showBanner,
  fadeOutWithin,
} from "./src/duel/duel-motion.js";

import { createDuelSounds, duelSoundPath } from "./src/duel/duel-sfx.js";

import {
  VISUAL_EFFECTS,
  effectOn,
  effectChosen,
  applyEffectOptions,
  effectPresetsMarkup,
  matchingPreset,
  presetSettings,
  PERFORMANCE_OFF,
  setForcedEffectsOff,
} from "./src/ui/effect-options.js";
import {
  uploadReplays,
  replayRows,
  replayCount,
  KEPT_DUELS,
  saveRecording,
  captureBehaviour,
  uploadBehaviour,
  sendUnsentFlags,
  runReplayIndex,
  loadReplay,
  localReplaysOn, // Dec 23b
  setLocalReplays,
} from "./src/replays/replays.js";
import {
  SLOW_MS,
  promptKind,
  decisionCard,
  noteSlowDecision,
} from "./src/ai/cpu-slow-report.js";
import { ReplayViewer } from "./src/replays/duel-replay-viewer.js";
import {
  packReplayFile,
  readReplayFile,
  replayFileName,
  replayTeams,
  shareReplayFile,
} from "./src/replays/replay-files.js";
import { replayTiles } from "./src/collection/replay-list.js";

import {
  setUploadRules,
  recordStat,
  recordRunResult,
  relicResultGroups,
  recordCpuResult,
  fetchCpuStats,
  startStats,
  fetchStats,
  observeTagStats,
  personalPlaySeconds,
  statsEnabled,
  setStatsEnabled,
  winLossText,
  winLossAttrs,
} from "./src/core/global-stats.js";
// Modded play sends only the worldwide counters; results that name duelists need looks-only mods (user, 2026-12-08).
setUploadRules({
  counts: () => uploadAllowed("stats"),
  results: resultsAllowed,
});

import { isShopUltra, announceShopUltra } from "./src/shop/shop-ultra.js";
import { playRelicFusion } from "./src/relics/relic-fusion-fx.js";

import {
  typeIcon,
  genreIcons,
  searchButton,
  matchesSearch,
  openSearch,
  clearSearch,
  DECK_STATUS_OPTIONS,
  deselectIcon,
  deckSearchButtons,
  autoColumnsAcross,
  splitDeckMarkup,
  saveDeckScroll,
  restoreDeckScroll,
  deckSplitColumns,
  splitStyle,
  isExtraDeckCard,
  splitCounts,
} from "./src/cards/card-search.js";

import {
  addedArchetypeLines,
  cardFacts,
  displayCardText,
} from "./src/cards/card-inspection.js";
import {
  effectChoices,
  procedureChoices,
  relicSummonWays,
  optionChoices,
} from "./src/duel/effect-chooser.js";
import { systemStrings } from "./src/generated/system-strings.js";

import { installShopGestures } from "./src/shop/shop-gestures.js";

import {
  victoryRewardsMarkup,
  packSummary,
  cursedMarkup,
  curseIcons,
  curseIconFile,
  curseDescription,
  curseInfoMarkup,
  matchesFilters,
  EFFECT_FILTERS,
  materialStatus,
} from "./src/packs/experience-ui.js";

import { openPacks } from "./src/packs/pack-opening.js";

import { isCardWin, playCardWin } from "./src/duel/exodia-finale.js";
import { isGunWin, playGunWin } from "./src/duel/gun-win.js"; // Gun's keyed clip (relics_dec24b)
import { registerWinAnimation } from "./src/duel/win-animations.js"; // Dec 23b: mods' win animations
import "./src/mods/mod-win-animations.js";

import { installDesktopStorage } from "./src/platform/desktop-storage.js";

import { CPUViewer } from "./src/replays/cpu-viewer.js";
import {
  SandboxSetup,
  loadSandboxSetup,
  recordFreeTournamentDuel,
} from "./src/modes/sandbox-setup.js";
import {
  turnLimitResult,
  entryName as tournamentEntryName,
} from "./src/replays/cpu-tournament.js";
import { shuffleCPUMainDecks } from "./src/ai/cpu-deck-model.js";
import {
  addSavedCPUDeck,
  CPUDeckEditor,
  savedRunDeck,
  setSavedDeckScope,
  savedRandomCards,
} from "./src/deck/cpu-deck-editor.js";
import {
  collectionDeckList,
  collectionDecksMarkup,
  collectionEditorContent,
  confirmDeleteCollectionDeck,
  openCollectionDeckEditor,
} from "./src/deck/collection-decks.js"; // Dec 23: Collection › My decks

import {
  relicImage,
  relicArtwork,
  relicIconArt,
  activeTagCharacters,
} from "./src/cosmetics/ui-art.js";
import {
  relicCard,
  relicLedger,
  permanentCurseEntries,
  fusionHint,
  setFusionState,
  setPureChaosText,
  pureChaosMarkup,
} from "./src/relics/relic-inspect.js";
import { usableRelicsCached } from "./src/relics/relic-usable.js";
import {
  deckKindsMarkup,
  extraDeckMarkup,
  deckTraitsMarkup,
  useDeckTraits,
} from "./src/deck/deck-counts.js";
// 50K survey, Dec 10: the Tag and Draft deck editors read the same "Deck Attribute and Type Counts" toggle.
useDeckTraits(() => !!state?.settings?.deckTraitCounts);
import {
  markAllMarkup,
  handleMarkAllClick,
  closeMarkAllMenus,
} from "./src/cards/mark-all.js";
import {
  levelText,
  levelBadge,
  relicFreeText,
} from "./src/campaign/challenge-level.js";

import { promptContext, reactionContext } from "./src/engine/prompt-context.js";

import { TagUI } from "./src/multiplayer/tag-ui.js";
import {
  autoUpdateSetting,
  changeAutoUpdate,
  fillAutoUpdate,
} from "./src/platform/desktop-auto-update.js";
import { tagDeckEditable } from "./src/multiplayer/tag-finale.js";
import {
  FreeTagDuel,
  freeTagTeams,
  freeTagActive,
} from "./src/modes/free-tag-duel.js";
import { howToPlayMarkup, showCurrentTopic } from "./src/modes/how-to-play.js";
import { hotseatEngine } from "./src/modes/hotseat-duel.js";
import { setTestDuelStarter } from "./src/mods/mod-test.js";
import { SpectateUI } from "./src/multiplayer/spectate-ui.js";
import {
  watchSnapshot,
  watchCues,
  watchDelay,
  watchFast,
  watchBarMarkup,
} from "./src/replays/watch-duel.js";
import { yataSurrender } from "./src/ai/yata-lock.js";

import {
  artCacheRules,
  cardImages,
  preloadCards,
} from "./src/core/card-assets.js";
import {
  largePicture,
  setupHdCardArt,
  showHdPictures,
} from "./src/cards/hd-card-art.js";
import {
  fillHdCardArtRow,
  hdCardArtAction,
  hdCardArtSetting,
  setupHdCardArtWindow,
} from "./src/cards/hd-card-art-window.js";
import {
  setupLocalizedCards,
  resetLocalizedCards,
  localizedImage,
  warmLocalizedCards,
  prioritizeLocalizedCard,
} from "./src/cards/localized-cards.js";
import {
  RANDOM_PACK,
  RANDOM_PACK_TEXT,
  setupRandomCards,
  syncRandomCards,
  prepareEngine,
  drawRandomCards,
  needsDrawing,
  drawInBackground,
  hatLoading,
  addDraftRandomCards,
  addSavedRandomCards,
  randomCardEntry,
} from "./src/cards/random-cards.js";

import { startPython } from "./src/python/python-host.js";
import {
  stderrTail,
  details as bootDetails,
  startupRetried,
  clearRetry,
  retryOnce,
  copyText,
} from "./src/python/boot-diagnostics.js";
// Startup stage and Python diagnostics for the "Could not start" screen (boot-diagnostics.js).
let bootDiag = null;

import { MobileDuel, M, R, I, B, L, P } from "./src/engine/duel.js";
import { japaneseNames } from "./src/campaign/character-names.js";
import {
  LANGUAGES,
  savedLanguage,
  browserLanguage,
  setLanguage,
  setJapaneseNames,
  attachContent,
  currentLanguage,
  flagSvg,
  cardMatchesQuery,
  relicMatchesQuery,
  relicSearchText,
  foldSearch,
  localCardText,
  currentLocale,
  t as tr,
} from "./src/core/i18n.js";
import {
  EVERYONES_CLASS,
  loadFavouritePacks,
  isFavouritePack,
  toggleFavouritePack,
  favouritesFirst,
  packStar,
  packFavouriteToggle,
  favouritesInStock,
  favouritesClear,
} from "./src/packs/pack-favourites.js";
import {
  relicLockButton,
  relicLockClass,
  relicBanishButton,
  relicBanishPrice,
  shopRelicPrice,
} from "./src/relics/relic-lock.js";
let banishArmed = null;
import {
  relatedIndex,
  relatedCards,
  relatedCount,
  mountRelated,
  mountRelatedStrip,
} from "./src/cards/related-cards.js";
import {
  Lesson,
  startLessonDuel,
  LESSON_PLAYER,
  LESSON_OPPONENT,
  LESSON_POOL,
  LESSON_LP,
  FINISH,
} from "./src/modes/tutorial-duel.js";
import { LessonCoach } from "./src/modes/tutorial-coach.js";
import {
  stacksOn,
  setStacks,
  bindStackSettings,
  groupStacks,
  stackButton,
  tapIntent,
  applyTaps,
  steadyTap,
  steadyStackOrder,
} from "./src/deck/deck-stacks.js";
bindStackSettings(
  () => state?.settings,
  () => {
    if (state?.settings) command("settings", state.settings);
  },
);
import { installAttackDrag } from "./src/duel/attack-drag.js";
import {
  shopTourAfterRender,
  startShopTour,
  closeShopTour,
} from "./src/shop/shop-tour.js";
import {
  routesTourAfterRender,
  closeRoutesTour,
} from "./src/campaign/routes-tour.js";
import {
  installGalleryPlayer,
  playerBarMarkup,
  trackBeside,
} from "./src/audio/gallery-player.js";
import { installRouteRelicHover } from "./src/campaign/route-relic-hover.js";
import { runRowMarkup, toggleRunDetails } from "./src/campaign/run-history.js";
import { installHandDrag, resetHandDrag } from "./src/duel/hand-drag.js";
import { installHoldToRead, rightClickCard } from "./src/cards/hold-to-read.js";
import { restartPress } from "./src/campaign/restart-presses.js";
import { relicSkipAsks } from "./src/relics/relic-skip.js";
import {
  installCardNav,
  cardNavAttach,
  closeCardArt,
  noteCardNavSource,
} from "./src/cards/card-nav.js";
import { lpText } from "./src/engine/lp-cap.js";
// ATK, DEF and damage show ∞ at the 1,000,000 cap (stat-cap.js, 2026-12-01).
import { statText, signedStatText } from "./src/engine/stat-cap.js";
import {
  adminAction,
  isDuelAdmin,
  showAdminText,
} from "./src/multiplayer/room-admin.js";
import {
  cheatModeOn,
  cheatButton,
  cheatPanel,
  setCheatTab,
  setRelicFilter,
  wireCheatPanel,
  syncRelicGroups,
} from "./src/core/cheat-mode.js";
import {
  floppyIcon,
  deckSlots,
  slotFromDeck,
  deckFromSlot,
  withSlot,
  deckSlotsMarkup,
  saveOverMarkup,
} from "./src/deck/deck-slots.js";

import {
  cardRecord,
  groupCards,
  duelProjection,
  archetypeNames,
  visibleInspection,
} from "./src/dual-screen/dual-screen-model.js";
import { createThumbnails } from "./src/dual-screen/card-thumbnails.js";
import {
  installDualScreen,
  showSnapshotExport,
} from "./src/dual-screen/dual-screen-host.js";
import { createWebBridge } from "./src/dual-screen/dual-screen-web.js";
import {
  openCardLookup,
  cardLookupOpen,
  lookupButton,
} from "./src/cards/card-lookup.js";

// EDOPro card type bits (card.data.type).
const TYPE_MONSTER = 0x1;
const TYPE_SPELL = 0x2;
const TYPE_TRAP = 0x4;
const TYPE_NORMAL = 0x10;
const TYPE_EFFECT = 0x20;
const TYPE_FUSION = 0x40;
const TYPE_RITUAL = 0x80;
const TYPE_TOKEN = 0x4000;
// Blood Toll (a shadow relic): shop prices are paid in LP, this many LP per gold.
const LP_PER_GOLD = 10;
// EDOPro position bits: POS_FACEUP_ATTACK | POS_FACEUP_DEFENSE.
const POS_FACEUP = 0x5;
// EDOPro phase bits used by the phase buttons (data-phase).
const PHASE_BATTLE_START = 0x8;
const PHASE_MAIN2 = 0x100;
const PHASE_END = 0x200;
const app = document.querySelector("#app"),
  modal = document.querySelector("#modal");

let duelScene = null,
  duelSceneOwner = null,
  duelSceneNumber = 0;
installVectorBackgrounds(app, modal, () => ({
  ...state?.settings,
  ...(destinyPerfOn() ? { performanceMode: true } : {}),
  duelScene:
    duelSceneOwner && snapshot && duelSceneOwner === engine ? duelScene : null,
}));
// Endless ambient loops share one 50 ms tick (ambient-clock.js), so the screen is redrawn 20 times a second for them.
installAmbientClock();

// Escapes text for innerHTML. Every player- or mod-supplied string put into markup goes through this.
const esc = (text) =>
  String(text ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );

setEmoteVolumeReader(() => state?.settings?.voice / 100 || 0);

// selectedLevels / selectedVariants: per-character level and variant picks made on the character screen.
let selectedLevels = {},
  selectedVariants = {};

// start (user, 2026-11-27): opened from the level badge in the difficulty dialog, picking a level starts the run on it.
function levelMenu({ start = false } = {}) {
  const beaten = state.profile.character_levels?.[selected] ?? -1,
    open = unlockedLevel(state.profile, selected);
  // One level button; a locked level says which level to beat first.
  const row = (level, text, locked = false) =>
    `<button data-do="${start ? "choose-level-start" : "choose-level"}" data-level="${level}" ${locked ? "disabled" : ""}>${levelBadge(level)}<span class="challenge-level-copy"><b>${locked ? "Beat lvl " + (level - 1) + " to unlock" : text}</b>${locked ? "<small>??????????</small>" : level > 1 ? "<small>Includes all previous modifiers</small>" : ""}${level >= 0 && level <= beaten ? "<small>Completed</small>" : ""}</span></button>`;
  dialog(
    "Challenge level",
    `<p>Modifiers accumulate. Clear a full run to unlock the next level for this character.</p>${sharedStart(state.profile) > beaten + 1 ? `<p class="muted" data-no-i18n>${translateWith("Three of your duelists have beaten Level {0}, so every duelist can start at Level {1}.", sharedBeaten(state.profile), sharedStart(state.profile))}</p>` : ""}<div class="level-list">${state.profile.relicless_unlocked ? row(-1, relicFreeText) : ""}${levelText.map((text, i) => row(i, text, i > open)).join("")}</div>`,
  );
}

// Screen state shared by all functions below. py: the Python host; content: static game data from Python; state: the
// latest state JSON from the backend (profile, settings, run); screen: name of the screen on show (see render());
// engine/snapshot: the duel engine and its newest board snapshot while a duel is open; busy: a command is running.
let py,
  content,
  state,
  screen = "loading",
  selected = 0,
  menuIndex = 0,
  engine,
  snapshot,
  busy = false,
  aiTimer,
  preview = 0,
  returnScreen = "title",
  previousScreen = "title",
  pickSet = new Set(),
  placeSet = [],
  lastPhase = null,
  lastLP = null;

let toastQueue = [],
  toastBusy = false,
  music = new Audio(),
  sfx = new Audio(),
  menuSfx = new Audio();
music.loop = true;

setUISoundVolume(
  () => Number(state?.settings?.menu || 0) / 100,
  () => Number(state?.settings?.voice || 0) / 100,
);

// cardsById: card id -> card record from content.cards (filled in boot()). previewRenders: cache of drawn card previews.
const cardsById = new Map(),
  previewRenders = new WeakMap();

// Dec 23b (TricMagic, Discord: a replay's randomized card showed its donor's scan and the run's card): while a replay is
// watched, its own randomized cards and pictures (duel-replay-viewer.js) come first; another run reuses the same ids.
let replayRandom = null;
// Looks up a card record by id (string or number).
const card = (id) => replayRandom?.randomCard(id) || cardsById.get(Number(id));

// In another language a card shows its translated picture once localized-cards.js has drawn it (2026-11-20).
// The picture a card's art comes from: a mod's or randomized card's own picture, else the scan.
const cardSource = (id) =>
  cardImages.get(Number(id)) || `assets/cards/${id}.jpg`;
const standardImage = (id) => localizedImage(Number(id)) || cardSource(id);
// The styled cards (Cosmetics › Card Style) come before the standard picture once card-styles.js has drawn them.
const image = (id) =>
  replayRandom?.randomPicture(id) ||
  styledImage(Number(id)) ||
  standardImage(id);
setupLocalizedCards({ card });
setupCardStyles({ card, source: cardSource, standard: standardImage });
// HD card art (Settings > Display in the installed apps) only replaces a card's ordinary scan, never a picture of its own.
setupHdCardArt({
  language: currentLanguage,
  shown: image,
  usesScan: (id) =>
    !replayRandom?.randomPicture(id) &&
    !styledCardsOn() &&
    cardSource(id) === `assets/cards/${id}.jpg` &&
    !(artCacheRules.modsOn && artCacheRules.modPath(cardSource(id))),
});
// The picture tag of a card shown large.
const largeCardImage = (id) =>
  `<img src="${largePicture(id, image(id))}" data-large-card="${id}">`;
// Pixel Art look (2026-11-19): face-up duel cards in hand and on the field are drawn as their art inside a frame in the
// card's colour (mobile.css, data-frame); randomized cards add 'random' for a rainbow edge. Other looks ignore it.
const cardFrame = (id) => {
  const cardInfo = card(id),
    cardType = Number(cardInfo?.data?.type) || 0;
  return (
    (cardType & TYPE_TOKEN
      ? "token"
      : cardType & TYPE_SPELL
        ? "spell"
        : cardType & TYPE_TRAP
          ? "trap"
          : cardType & TYPE_FUSION
            ? "fusion"
            : cardType & TYPE_RITUAL
              ? "ritual"
              : cardType & TYPE_EFFECT
                ? "effect"
                : "normal") + (cardInfo?.randomized ? " random" : "")
  );
};
// Pack info, including the Random Pack (random-cards.js), which is not a real booster in content.packs.
const packInfo = (id) =>
  content.packs.find((pack) => pack.id === id) ||
  (id === RANDOM_PACK.id ? RANDOM_PACK : undefined);

// Copycat's Randomizer loadout builds its own deck, so it reads as that loadout, not as the deck-copying Copycat.
const character = () => {
  const duelist = content.characters[state.run.character];
  return state.run.variant === 1 && duelist?.alternate?.randomized
    ? { ...duelist, ...duelist.alternate, name: duelist.name }
    : duelist;
};

// The old card cut-out icons for deck, duel, settings, shop and relics are retired (2026-11-05): line icons or plain text instead.
const uiIcons = {
  "buy-selected": "coins",
  achievements: "achievements",
  tutorial: "tutorial",
};

// Card stack in the deck editor's icon style, for icon-only "Edit deck" buttons.
const deckEditIcon =
  '<svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="8" y="2.5" width="12" height="16" rx="1.8"/><path d="M5 6v13.5A2 2 0 0 0 7 21.5h9"/><path d="m11.5 9.5 2.5-2.5 2.5 2.5-2.5 2.5Z"/></svg>';
// Dueling Engine's fixed deck opens the deck editor read-only from the shop and routes (Discord 2026-11-29, Eriko: the
// deck was only shown once, when chosen). Copycat has none: its deck is copied from the next opponent.
const deckButtonLabel = (run) =>
  character().copycat
    ? ""
    : fixedDeck(run, character())
      ? "View deck"
      : "Edit deck";
// What Faulty Printer and Corrupted Ink changed on the cards just bought; "" when nothing.
function purchaseNotices() {
  const misprints = (state.run.last_misprints || [])
      .map(misprintNoticeLine)
      .join(""),
    ink = inkNoticeMarkup(state.run, (id) => card(id)?.name || "", esc);
  return `${ink}${misprints ? `<div class="misprints"><b>Faulty Printer misprints:</b>${misprints}</div>` : ""}`;
}
// Bought cards open no window (user, 2026-12-29); only a relic that changed them is still announced.
function showPurchaseNotices() {
  const notices = purchaseNotices();
  if (notices) dialog("Added to collection", notices);
}
// The bought cards, packs and decks at these places of the shop fly to its Edit deck button (card-flight.js). An open
// window would hide them, so they wait until it closes.
function flyBoughtCards(places) {
  if (modal.open) {
    modal.addEventListener("close", () => flyBoughtCards(places), {
      once: true,
    });
    return;
  }
  if (screen !== "shop") return;
  const pictures = places
    .map((place) => app.querySelector(`[data-shop-item="${place}"] img`))
    .filter(Boolean);
  flyPurchases(pictures, app.querySelector('[data-do="draft"]'));
}
// The shadow relic screen only shows the decklist; it never opens the deck editor (user, Dec 15).
const deckListIconButton = (r) =>
  deckButtonLabel(r)
    ? `<button class="navigation-icon-button" data-do="run-deck-list" aria-label="View deck" title="View deck">${deckEditIcon}</button>`
    : "";
// The cards of the run's deck, or of its collection (the pool cards that are not in the deck), main cards first.
// cardMarkup(id) draws one card; by default a button that opens the card window.
function runCardsMarkup(
  r,
  kind = "deck",
  cardMarkup = (id) => cardButton(id, `data-inspect="${id}"`),
) {
  const inDeck = new Set(r?.selected || []),
    picks =
      kind === "collection"
        ? (r?.pool || []).map((_, i) => i).filter((i) => !inDeck.has(i))
        : [...inDeck];
  const cards = picks
      .map((i) => card(r.pool?.[i]))
      .filter(Boolean)
      .sort(frameLevelName),
    main = cards.filter((c) => !isExtraDeckCard(c)),
    extra = cards.filter((c) => isExtraDeckCard(c));
  const grid = (list) =>
    `<div class="cardgrid pile-inspection">${list.map((c) => `<div>${cardMarkup(c.id)}</div>`).join("")}</div>`;
  return grid(main) + (extra.length ? `<h3>Extra Deck</h3>${grid(extra)}` : "");
}
const showRunDeckList = (r) => dialog("Your deck", runCardsMarkup(r));
// A relic's choice window with View deck at its top right (choice-peek.js), and View collection where asked for (codey,
// Discord Dec 16; user, Dec 19, Dec 23 and Dec 25). It has no Close button.
function choiceDialog(title, body, run, options) {
  dialog(title, body, false);
  addChoicePeek(modal, run, (kind) => runCardsMarkup(run, kind), options);
}
// A Type/Attribute declaration in a duel (Genetic Override's DNA Surgery choice) folds out the run's deck in place. The
// cards are drawn only when it is opened, and are not buttons (a card window would cover the declaration).
const deckPeek = (r) =>
  r?.selected?.length
    ? `<details class="deck-peek"><summary>View deck <small>${r.selected.length}</small></summary><div class="deck-peek-cards"></div></details>`
    : "";
document.addEventListener(
  "toggle",
  (e) => {
    const d = e.target;
    if (!d.matches?.("details.deck-peek") || !d.open) return;
    const box = d.querySelector(".deck-peek-cards");
    if (box && !box.childElementCount)
      box.innerHTML = runCardsMarkup(state?.run, "deck", (id) =>
        pickCardButton(id, "", false),
      );
  },
  true,
);
// The deck editor's way back to the shop (Discord UI notes, Dec 20: "very easy to miss"): the shop icon with the word
// Shop, in the accent colour of the shop's own Edit deck button, so the two read as one pair.
const deckShopButton = () =>
  `<button class="navigation-icon-button deck-shop-button" data-do="shop" aria-label="Back to shop" title="Back to shop"><svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${navigationIcons.shop}</svg><span>Shop</span></button>`;
// Icon button that opens the deck editor/viewer; '' when the duelist has no deck button.
const deckIconButton = (run) => {
  const label = deckButtonLabel(run);
  return label
    ? `<button class="navigation-icon-button" data-do="draft" aria-label="${label}" title="${label}">${deckEditIcon}</button>`
    : "";
};

const navigationIcons = {
  draft:
    '<rect x="8" y="2.5" width="12" height="16" rx="1.8"/><path d="M5 6v13.5A2 2 0 0 0 7 21.5h9"/><path d="m11.5 9.5 2.5-2.5 2.5 2.5-2.5 2.5Z"/>',

  settings:
    '<path d="m9 3 .6-2h4.8l.6 2 1.6.9 2-.5 2.4 4.2-1.4 1.5v1.8l1.4 1.5-2.4 4.2-2-.5-1.6.9-.6 2H9l-.6-2-1.6-.9-2 .5-2.4-4.2 1.4-1.5V9.1L2.4 7.6l2.4-4.2 2 .5Z" transform="translate(0 2)"/><circle cx="12" cy="12" r="3.3"/>',

  shop: '<path d="M3 10v11h18V10M2 6l2-3h16l2 3v4c0 3-5 3-5 0 0 3-5 3-5 0 0 3-5 3-5 0 0 3-5 3-5 0V6ZM2 6h20M7 6v4m5-4v4m5-4v4M6 16h12M6 16v5m12-5v5"/>',
};
// The character select's settings button is the same gear (user, 2026-11-18).
navigationIcons["character-settings"] = navigationIcons.settings;
// Character select: a die picks a random unlocked duelist without starting a run (user, 2026-11-24).
// Saved decks (deck-slots.js, user 2026-11-27): a floppy disc beside the relics icon on the deck screen.
navigationIcons["deck-slots"] = floppyIcon;
navigationIcons["random-character"] =
  '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><g fill="currentColor" stroke="none"><circle cx="8.2" cy="8.2" r="1.5"/><circle cx="15.8" cy="8.2" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="8.2" cy="15.8" r="1.5"/><circle cx="15.8" cy="15.8" r="1.5"/></g>';

// Duel side buttons are square icons stacked on top of each other (user, 2026-11-29): Options is the settings gear,
// Log is three lines in a box. The cheat C button sits above them in the same size.
const logBoxIcon =
  '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M7.5 8.5h9M7.5 12h9M7.5 15.5h9"/>';
// Square icon button used on the duel screen (data-do names the action handled in action()).
const squareBtn = (label, action, icon, cls = "") =>
  `<button class="${cls} duel-square-button" data-do="${action}" aria-label="${esc(label)}" title="${esc(label)}"><svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icon}</svg></button>`;
// The standard button builder. data-do="<action>" is routed to action(); buttons with an icon in navigationIcons
// render as icon-only, others may get a small image from uiIcons. Mods' CSS selects these classes.
const btn = (label, action, extra = "", cls = "") =>
  navigationIcons[action]
    ? `<button class="${cls} navigation-icon-button" data-do="${action}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}><svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${navigationIcons[action]}</svg></button>`
    : `<button class="${cls}" data-do="${action}" ${extra}>${uiIcons[action] ? `<img class="ui-icon" src="assets/ui/${uiIcons[action]}.png" alt="">` : ""}${label}</button>`;

// Confirm/cancel button used on duel prompts: text plus a check or cross icon.
const duelDecision = (label, action, extra = "", cancel = false) =>
  btn(
    `<span class="duel-decision-label">${esc(label)}</span><span class="duel-decision-icon" aria-hidden="true">${cancel ? "✕" : "✓"}</span>`,
    action,
    `aria-label="${esc(label)}" title="${esc(label)}" ${extra}`,
    cancel ? "duel-cancel" : "duel-confirm",
  );

// Confirm (check) button of a duel prompt.
const duelConfirm = (label, action, extra = "") =>
  duelDecision(label, action, extra);

// Cancel (cross) button of a duel prompt.
const duelCancel = (label, action, extra = "") =>
  duelDecision(label, action, extra, true);

// Shiny cards (shiny-cards.js): a tile shows the player's own shiny foil; showPile sets cardOwner while it lists a pile.
let cardOwner = 0;
// Card tile button; data-preview makes a tap open the card preview, mis marks a misprint, active shows it selected.
const cardButton = (id, extra = "", active = false, mis = false) =>
  `<button class="cardbtn ${active ? "selected" : ""}" data-preview="${id}" ${extra}>${mis ? '<b class="misprint">MISPRINT</b>' : ""}<img draggable="false" loading="lazy" src="${image(id)}" alt="${esc(card(id)?.name || "Card")}">${shinyFoil(id, cardOwner)}<span>${esc(card(id)?.name || "Card")}</span></button>`;

// Title menu cards: [title, card id of the art (assets/menu/<id>.jpg), frame class, subtitle, data-do action].
const baseMenu = [
  [
    "Online",
    14731897,
    "spell",
    "Tag Duels · Draft Duels · Ultimate Collector",
    "online",
  ],
  ["Continue", 30834988, "trap", "Return to your saved journey.", "continue"],
  ["New Run", 71625222, "effect", "Start a new journey", "characters"],
  [
    "Free Duels",
    12183332,
    "spell",
    "Any deck, any opponent, any relics. Nothing is saved.",
    "sandbox",
  ],
  [
    "Cosmetics",
    38033121,
    "effect",
    "Duel Looks and card sleeves.",
    "cosmetics",
  ],
  [
    "Settings",
    23171610,
    "spell",
    "Adjust audio, visuals, gameplay, and data-sharing settings.",
    "settings",
  ],
  [
    "Watch CPU duel",
    28566710,
    "trap",
    "Observe and test two opponent AIs.",
    "cpu",
  ],
  [
    "Shadow Betting",
    83241722,
    "trap",
    "Bet on CPU duels. Grow your winnings.",
    "duel-bets",
  ],
  [
    "Collection",
    75500286,
    "spell",
    "Every card, booster and relic.",
    "collection",
  ],
  [
    "Stats",
    67048711,
    "spell",
    "Your device, worldwide and character records.",
    "stats",
  ],
  [
    "Achievements",
    32012841,
    "normal",
    "Your feats and lifetime progress.",
    "achievements",
  ],
  [
    "Tutorial",
    91595718,
    "spell",
    "Learn the field, shops and controls.",
    "tutorial",
  ],
];
const onlineMenu = [
  ["Tag Duels", 81332143, "spell", "Team up with a friend.", "tag"],
  [
    "Draft Duels",
    3549275,
    "effect",
    "Draft relics and boosters between duels. Challenge a friend.",
    "draft-pvp",
  ],
  COLLECTOR_MENU_CARD,
  ["Main Menu", 71625222, "trap", "Return to the main menu.", "main-menu"],
];

// A broken card or relic script otherwise just does nothing. Say so once per duel, so it gets flagged.
const scriptErrorsShown = new WeakMap();
MobileDuel.onScriptError = (text, duel) => {
  if (
    !/\.lua"?\]?:\d+:|attempt to /.test(String(text)) ||
    scriptErrorsShown.get(duel) === duel.presentationDuel
  )
    return;
  scriptErrorsShown.set(duel, duel.presentationDuel);
  toast(
    "A card effect ran into an error and may not have worked. Please report it with Options → Send a Flag.",
  );
};
// Shows a short popup message. Python errors are reduced to their readable ValueError/AssertionError text.
// Messages queue and the same message is never stacked.
function toast(text, { replace = false } = {}) {
  const raw = String(text ?? ""),
    validation = raw.match(/(?:ValueError|AssertionError): ([^\n]+)/g);

  const message =
    validation?.at(-1)?.replace(/^(?:ValueError|AssertionError): /, "") ||
    (/Traceback \(most recent call last\)/.test(raw)
      ? "That action could not be completed. Please try again."
      : raw);

  // The same message is never stacked (user, 2026-11-11: tapping an item you can't afford several times kept the popup up
  // for 4 seconds per tap). It shows again only once the one on screen is gone.
  if (message === toastShowing || toastQueue.includes(message)) return;
  // replace: the new message takes over the one on screen at once (Kzulu, 2026-11-12: tapping another locked sleeve
  // waited for the previous sleeve's condition to time out).
  if (replace && toastBusy) {
    clearTimeout(toastTimer);
    toastBusy = false;
    toastShowing = null;
    toastQueue.unshift(message);
    showToast();
    return;
  }
  toastQueue.push(message);
  showToast();
}

// Windows app launchers up to build 4 swallow every target="_blank" link (Discord, 2026-12-01: "the discord button in the
// game doesn't work"). Build 5 opens them in the browser; older ones get the link copied instead of a dead click.
document.addEventListener(
  "click",
  (e) => {
    const desktop = window.ShadowDesktop;
    if (!desktop || desktop.platform === "linux" || desktop.launcherBuild >= 5)
      return;
    const a = e.target?.closest?.('a[target="_blank"][href^="https://"]');
    if (!a) return;
    e.preventDefault();
    const url = a.href,
      done = (ok) =>
        toast(
          ok
            ? tr("Link copied. Paste it into your browser's address bar.")
            : url,
          { replace: true },
        );
    // Fallback copy without navigator.clipboard: a hidden textarea and execCommand('copy'); true if it worked.
    const old = () => {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = url;
        textarea.style.cssText = "position:fixed;opacity:0";
        document.body.append(textarea);
        textarea.select();
        const ok = document.execCommand("copy");
        textarea.remove();
        return ok;
      } catch {
        return false;
      }
    };
    try {
      navigator.clipboard.writeText(url).then(
        () => done(true),
        () => done(old()),
      );
    } catch {
      done(old());
    }
  },
  true,
);

// Short messages stay 3 seconds; longer ones keep 4.2 so they can be read.
let toastShowing = null,
  toastTimer = 0;
// Takes the next message off toastQueue and shows it in #toast, then hides it after a timeout and shows the next.
function showToast() {
  if (toastBusy || !toastQueue.length) return;
  toastBusy = true;
  const el = document.querySelector("#toast");
  toastShowing = toastQueue.shift();
  el.textContent = toastShowing;
  el.classList.add("show");
  toastTimer = setTimeout(
    () => {
      el.classList.remove("show");
      toastBusy = false;
      toastShowing = null;
      showToast();
    },
    toastShowing.startsWith("Could not save")
      ? 8000
      : toastShowing.length > 60
        ? 4200
        : 3000,
  );
}

let lastPersistedData = null;
// Dec 24 (Discord promise: two copies of the game after an update): the start claims the save just before reading it;
// a copy that sees a newer claim stops saving and shows a notice that stays on top (supersededNotice).
let supersededDialog = null;
// Shows the "open somewhere else" notice, or puts it back on top (a game window may have been opened over it).
function supersededNotice() {
  if (!supersededDialog?.isConnected) {
    supersededDialog = showSupersededNotice();
    return;
  }
  supersededDialog.close();
  supersededDialog.showModal();
}
const saveOwner = createSingleInstance({ onSuperseded: supersededNotice });
// The browser can wipe this site's storage while the game runs (iPad, Discord Dec 10): storage-watch.js puts the settings,
// cloud save switch and code and the save back from memory. A mod's own save and the Android app's native save are not
// in localStorage, so only the normal web save is written back. bootSave covers a wipe before the first save.
let bootSave = null;
const STORAGE_WIPED =
  "This browser cleared the game's saved data while it was open. Your progress and cloud save settings were put back. Add the game to your Home Screen to keep its data safe.";
// Shown once the title screen is up when a start had to repair the save (itch.io, 2026-12-13: a power cut on a duel's
// reward screen left a save that stopped every start; save-files.js, mobile_backend.py restore_run, pwa-storage.js).
const SAVE_DAMAGED =
  "Part of your save could not be read after an interrupted save and was skipped. If progress is missing and you use cloud save, restore it in Settings › Saved Data › Restore from code.";
const RUN_SET_ASIDE =
  "Your run in progress could not be read after an interrupted save, so it was set aside. Your profile, unlocks and collection are safe.";
const SAVE_FROM_COPY =
  "Your latest save could not be read, so the last good copy kept on this device was loaded.";
// Dec 23b: the player chose "Start with a new save" on the unreadable-save screen (saveRescue).
const SAVE_FRESH =
  "You started with a new save. A copy of the damaged save is kept on this device: Settings › Saved Data › Other recovery options.";
const storageWatch = createStorageWatch({
  save: () =>
    modSave.active() || window.ShadowNative || !saveOwner.active() // Dec 24
      ? null
      : (lastPersistedData ?? bootSave),
  onRestored: ({ restored }) => {
    console.warn(
      "Storage was cleared while the game was open; restored from memory.",
    );
    if (restored === 1) toast(STORAGE_WIPED);
  },
});
// Back on the page (or leaving it): checks that browser storage still holds the save and refreshes the safety copy (storage-watch.js).
document.addEventListener("visibilitychange", () => {
  storageWatch.check();
  if (document.hidden) storageWatch.refresh();
});
setInterval(() => {
  if (!document.hidden) storageWatch.check();
}, 30000);

// A refused write (device storage full, or the browser's storage quota) says so; showToast keeps it up 8 seconds. On the
// web a kept replaced cloud save is dropped first to make room (device-backup.js storeWithRoom, 2026-12-08).
// Every changed save also queues a cloud upload (Discord 2026-12-08, Stylish Alastor: only finished duels did, so the
// cloud copy missed everything since the last duel). device-backup.js keeps the 30-second gap and the content check.
const SAVE_FAILED =
  "Could not save the game on this device, so your latest changes will be lost when you close it. Free up some storage space, then try again.";
// A save that fails during a duel never stops the duel (Windows app, 2026-12-08: "Selection could not resolve: Local save
// timed out", then a freeze: the response was applied but the CPU was never scheduled). The answer, the checkpoint on
// pause and the duel's finish are already applied in Python; only the device copy is behind. It warns once per duel,
// and the next save tries again (lastPersistedData only moves on a successful write). A rules error from Python is
// thrown before persist and still reaches the caller.
const DUEL_SAVE_ACTIONS = new Set(["response", "duel-checkpoint", "finish"]);
// Cloud save checkpoints: after these commands (a duel ends, the player leaves the shop for the next duel, a run starts)
// the save uploads if the last upload is at least device-backup.js BACKSTOP_GAP ago (user, 2026-12-29, to cut the
// Cloudflare bill). Hiding or closing the page uploads without that wait.
const CLOUD_CHECKPOINT_ACTIONS = new Set([
  "finish",
  "begin",
  "new",
  "restart-run",
  "secret-champion",
  "secret-relicless",
  "champion",
  "next-loop",
]);
let duelSaveWarned = null,
  // True while the device copy is behind because the last duel save failed ("Save and quit" must not say "saved" then).
  duelSaveBehind = false;
// Warns the player once per duel when the duel's autosave fails (storage full or blocked).
function duelSaveFailed(error) {
  console.warn("Duel save failed:", error?.message || error);
  duelSaveBehind = true;
  const key = state?.run?.duel?.id ?? engine ?? "duel";
  if (duelSaveWarned === key) return;
  duelSaveWarned = key;
  toast(SAVE_FAILED);
}
// Writes the whole save (profile + run slots) from Python to the platform's storage: mod save slot, Android
// ShadowNative, or the localStorage save key (shadow-run-mobile) (the web build swaps that for IndexedDB, see tools/build_pwa.py: keep
// that line's shape). Skips unchanged data. cloudCheckpoint also queues a cloud backup.
async function persist(cloudCheckpoint = false) {
  // Dec 24: another copy of the game claimed the save (single-instance.js); this one no longer writes it.
  if (!saveOwner.active()) return supersededNotice();
  storageWatch.check();
  const data = await py.saves();
  if (data === lastPersistedData) {
    if (cloudCheckpoint && uploadAllowed("backup")) deviceBackup.queue(data);
    return;
  }
  if (modSave.active()) {
    await modSave.store(data);
  } else if (window.ShadowNative) {
    if (!(await ShadowNative.store(data))) throw Error(SAVE_FAILED);
  } else
    try {
      storeWithRoom(localStorage, "shadow-run-mobile", data);
    } catch {
      throw Error(SAVE_FAILED);
    }
  lastPersistedData = data;
  duelSaveBehind = false;
  noteLocalSave();
  if (uploadAllowed("backup")) deviceBackup.queue(data);
}

// Backend commands run strictly one after another through this promise chain (see command()).
let commandQueue = Promise.resolve();

// The run's randomized cards (random-cards.js), fetched outside the command queue because a command is running.
async function fetchRandomCards() {
  return JSON.parse(
    await py.run("mobile_backend.dispatch(request_json)", {
      request_json: JSON.stringify({ action: "random-cards" }),
    }),
  ).result;
}

// Python answers from its worker (python-host.js, 2026-12-09), so the screen keeps taking taps while a command runs. A
// tap that names a shop slot or a pick would act on what was drawn before the answer (a reroll, then a buy of the old
// slot's index), so those wait until the command before them has been answered and drawn.
const SLOT_COMMANDS = new Set([
  "buy",
  "buy-many",
  "shop-reroll",
  "sell-relic",
  "relic-lock",
  "relic-banish",
  "reward-accept",
  "card-pick",
  "cursed-choose",
  "cursed-reroll",
  "cursed-skip",
  "boss-reroll",
]);
const SLOT_ACTIONS = new Set([
  "buy",
  "buy-selected",
  "confirm-deck-purchase",
  "shop-reroll",
  "sell-relic",
  "sell-relic-confirm", // Dec 23c
  "relic-lock",
  "relic-banish",
  "reward-accept",
  "card-pick-confirm",
  "cursed-choose",
  "cursed-reroll",
  "cursed-skip",
  "boss-reroll",
]);
// Counts shop-slot commands in flight; taps on SLOT_ACTIONS wait until it is 0 so an index never points at stale stock.
let slotCommands = 0;
// Sends one action to the Python backend (mobile_backend.dispatch) through the queue and returns the parsed result.
function command(action, value) {
  const payload = JSON.stringify({ action, value });
  const job = commandQueue.then(() => executeCommand(payload));
  commandQueue = job.catch(() => {});
  if (SLOT_COMMANDS.has(action)) {
    slotCommands++;
    // Frees the count once the command settles, whether it succeeded or failed.
    const done = () => {
      slotCommands--;
    };
    job.then(done, done);
  }
  return job;
}

// Runs one queued command: calls Python, applies the new state, records stats and replays, then returns the result.
async function executeCommand(payload) {
  const statsRequest = JSON.parse(payload),
    statsDuel = state?.run?.duel?.id,
    cpuDuel = !lesson && state?.run?.duel,
    cpuCharacter = state?.run?.character;
  // A finished duel hands the run's active playtime to the campaign (Discord 2026-12-08, thewildlink; run-playtime.js).
  const playId =
      statsRequest.action === "finish" &&
      !lesson &&
      !sandbox &&
      statsRequest.value &&
      typeof statsRequest.value === "object"
        ? runPlayId(state?.run)
        : null,
    playSeconds = pendingRunSeconds(playId);
  if (playSeconds > 0) {
    statsRequest.value.active_seconds = playSeconds;
    payload = JSON.stringify(statsRequest);
  }
  const result = JSON.parse(
    await py.run("mobile_backend.dispatch(request_json)", {
      request_json: payload,
    }),
  );
  if (playSeconds > 0) clearRunSeconds(playId, playSeconds);
  if (
    [
      "reward-progress",
      "pack-inspect",
      "category-cards",
      "card-sources",
      "cpu-catalog",
      "draft-duel-setup",
      "draft-random-cards",
      "sandbox-setup",
      "sandbox-relics",
    ].includes(statsRequest.action)
  )
    return result.result;
  const sleevesBefore = state?.profile
      ? new Set(state.profile.sleeves_earned || [])
      : null,
    modRunBefore = state?.run;
  state = applyCommandUpdate(state, result, statsRequest.action);
  if (await syncRandomCards(state?.randomCards, fetchRandomCards))
    drawInBackground(state?.run?.pool || []);
  warmLocalizedCards(state?.run?.pool);
  warmStyledCards(state?.run?.pool);
  announceSleeves(sleevesBefore, statsRequest.action);
  if (!lesson && !sandbox)
    noteModCommand(
      statsRequest.action,
      statsRequest.value,
      modRunBefore,
      state,
    );
  if (lesson) {
    lesson.saved = { ...state, run: lesson.saved.run };
    state = { ...state, run: lesson.run };
  }
  if (sandbox) {
    sandbox.saved = { ...state, run: sandbox.saved.run };
    state = { ...state, run: sandbox.run };
  }
  loadActiveFavourites();
  noteDeviceSyncChange(statsRequest.action);
  const cloudCheckpoint = CLOUD_CHECKPOINT_ACTIONS.has(statsRequest.action);
  if (result.persist !== false && statsRequest.action !== "device-sync-read") {
    if (DUEL_SAVE_ACTIONS.has(statsRequest.action))
      await persist(cloudCheckpoint).catch(duelSaveFailed);
    else await persist(cloudCheckpoint);
  }
  if (cloudCheckpoint) void deviceBackup.checkpoint();
  if (
    ["new", "secret-champion", "secret-relicless"].includes(statsRequest.action)
  )
    recordStat("runs", result.run?.started_at || result.run?.history_id);
  if (statsRequest.action === "begin")
    recordStat("duels", result.run?.duel?.id);
  if (statsRequest.action === "finish") resetDraftFilters(false);
  if (statsRequest.action === "finish" && statsDuel) {
    recordStat("duels", statsDuel);
    // The global win rates judge duelists by the players' own Duels: one the CPU played counts as a Duel only.
    if (!duelAutobattled) {
      recordStat(
        statsRequest.value.winner === 0 ? "wins" : "losses",
        statsDuel,
      );
      recordCpuResult(cpuDuel, cpuCharacter, statsRequest.value.winner === 0);
    }
    recordRunResult(result.run);
  }
  return result.result;
}

// Mods (mod-loader.js): what failed to load is shown once the title screen is up, then code mods start with the
// game's mod API (docs/modding/DESIGN.md).
async function modStartup() {
  const info = modsInfo();
  if (info.skipped)
    toast(
      "Mods were skipped because the last start did not finish. Open Mods to restart with them.",
    );
  if (info.folder?.length)
    toast("Installed from the mods folder: " + info.folder.join(", "));
  for (const problem of info.problems) toast(problem.split("\n")[0]);
  // "What's new" of mods updated since the last start, then the daily update check (mod-updates.js; never blocks).
  void startModUpdates({ dialog, toast });
  if (!modsActive()) return;
  // Events, menus, main-menu entries, emotes and screen edits from mods (mod-events.js); the title shows new entries.
  setupModUI({
    toast,
    dialog,
    go,
    showText: showAdminText,
    playSound: (path, gain = 1) => juice.effectSound(path, gain),
    showBubble: (text, own, seconds) =>
      showSpeechBubble(text, own, seconds) || showAdminText(text, seconds),
    baseMenu,
    // Rewards of mod events and menu buttons (mod_events.reward, 2026-12-09): the command, then what it gave.
    command,
    render: () => render(),
    pendingChoices: () => void offerGoldenCards(),
    curseName: (key) => content.curses?.[key]?.[0],
    showCards: (title, ids) =>
      dialog(
        title,
        `<div class="cardgrid">${ids.map((id) => cardButton(id, `data-inspect="${id}"`)).join("")}</div>`,
      ),
    // Menu buttons that trade cards (mod-events.js pickTrade, user Dec 11): the run's cards to pick from.
    run: () => state.run,
    card,
    cardTile: (id, extra) => cardButton(id, extra),
    // Mod variables kept across runs (mod-options.js variableValue, Dec 11) live in the profile.
    profile: () => state.profile,
  });
  if (screen === "title") render();
  await startCodeMods({
    scoped: (modId) => ({
      page: (def) => registerPage(modId, def),
      openPage: (id, data) => {
        openPage(modId, id, data);
        go("mod-page");
      },
      duel: (opts) => modDuel(modId, opts),
      winAnimation: (def) => registerWinAnimation(modId, def), // Dec 23b
    }),
    toast,
    dialog,
    go,
    command,
    render: () => render(),
    state: () => state,
    content: () => content,
    screen: () => screen,
    showText: showAdminText,
    playSound: (path, gain = 1) => juice.effectSound(path, gain),
  });
  await startDeckBuilderCode();
  await startRouteScreenCode();
  await startModCpus();
  modEvents.emit("ready", { screen });
}
// Mods' code/cpu.js (mod-cpu-code.js): a mod's own CPU for the opponent's side.
async function startModCpus() {
  setCpuCodeReport((text) => {
    addModProblems([text]);
    toast(text);
  });
  addModProblems(await startCpuCode(cpuCode()));
}
// Who a mod's CPU plays for in this solo Duel.
function cpuDuelFacts() {
  const run = state.run,
    duelist = (id) => ({
      id,
      name:
        (content.characters[id] || content.cpuWatchOpponents?.[id])?.name || "",
    });
  return {
    mode: sandbox ? "free" : "campaign",
    cpu: duelist(run?.duel?.opponent ?? run?.opponent),
    opponent: duelist(run?.character),
    boss: !sandbox && isBossRound(run),
  };
}
// Mods' code/deck-builder.js (mod-deck-builder.js, user Dec 12): the solo deck builder is the one screen code can change.
// The card a mod sees: plain values, the ATK/DEF the player sees (relics included).
function modDeckCard(i) {
  const r = state.run,
    c = card(r.pool[i]),
    d = c?.data || {},
    t = Number(d.type) || 0,
    monster = !!(t & 1),
    [atk, def] = monster ? deckStats(c, r, i, content.artifactInfo) : [0, 0];
  return {
    index: i,
    id: Number(r.pool[i]),
    name: c?.name || "",
    desc: c?.desc || "",
    typeName: c?.type || "",
    kind: monster ? "Monster" : t & 2 ? "Spell" : t & 4 ? "Trap" : "",
    extra: isExtraDeckCard(c),
    level: Number(c?.level) || 0,
    atk: Number(atk) || 0,
    def: Number(def) || 0,
    race: String(c?.race || ""),
    attribute: String(c?.attribute || ""),
    archetypes: [...(d.setcodes || [])],
    type: t,
    inDeck: r.selected.includes(i),
  };
}
async function startDeckBuilderCode() {
  const list = deckBuilderCode();
  if (!list.length) return;
  setDeckBuilderHost({
    view: modDeckCard,
    pool: () => (state.run?.pool || []).map((_, i) => i),
    deck: () => [...(state.run?.selected || [])],
    info: () => {
      const r = state.run || {};
      return {
        lp: Number(r.lp) || 0,
        coins: Number(r.coins) || 0,
        round: Number(r.round) || 0,
        duelist: r.character || "",
      };
    },
    readOnly: () => !!(state.run && fixedDeck(state.run, character())),
    // The backend checks the deck rules (copy limits, fixed decks) as for the player's own taps.
    toggle: async (list) => {
      if (screen !== "draft" || !state.run || !list.length) return false;
      flushDraftTap();
      try {
        await command("toggle", list.length > 1 ? list : list[0]);
        return true;
      } catch (e) {
        toast(e.message);
        return false;
      } finally {
        updateDraft();
      }
    },
    toast,
    redraw: () => {
      if (screen === "draft" && state.run) {
        draftSortCache = null;
        renderDraft();
      }
    },
  });
  addModProblems(await startDeckBuilderMods(list));
}
// Mods' code/opponent-select.js (mod-opponent-select.js, user Dec 12): the next-opponent screen, drawn and run by code.
// An opponent as a mod sees it; a hidden one keeps its name (the mod decides what to show: "revealed").
function modRouteOpponent(r, i) {
  const c = content.characters[i] || {},
    reward = r.route_rewards?.[i] || r.route_rewards?.[String(i)] || {},
    pack = reward.pack && content.packs.find((p) => p.id === reward.pack),
    boss = isBossRound(r);
  return {
    id: i,
    name: c.name || "",
    picture: c.sprite ? "assets/" + c.sprite : "",
    revealed: !!(
      boss ||
      (r.revealed_opponents || []).includes(i) ||
      hasSpyglass(r)
    ),
    boss,
    reward: {
      category: reward.key || "",
      label: reward.label || "",
      pack: reward.pack || "",
      packName: pack?.name || "",
      relic: reward.relic || "",
      relicName: reward.relic
        ? content.artifacts[reward.relic]?.[0] || reward.relic
        : "",
    },
    curses: (r.route_curses?.[i] || r.route_curses?.[String(i)] || []).map(
      (k) => content.curses?.[k]?.[0] || k,
    ),
  };
}
async function startRouteScreenCode() {
  const list = routeScreenCode();
  if (!list.length) return;
  setRouteScreenHost({
    opponents: () =>
      (state.run?.routes || []).map((i) => modRouteOpponent(state.run, i)),
    info: () => {
      const r = state.run || {};
      return {
        lp: Number(r.lp) || 0,
        coins: Number(r.gold) || 0,
        round: Number(r.round) || 0,
        duel: (Number(r.round) || 0) + 1,
        loop: Number(r.loop) || 0,
        boss: isBossRound(r),
        duelist: r.character ?? "",
      };
    },
    start: (id) => {
      if (screen !== "routes" || busy || !state.run?.routes?.includes(id))
        return false;
      return startDuel(false, id);
    },
    reveal: async (id) => {
      if (screen !== "routes" || !state.run?.routes?.includes(id)) return false;
      if ((state.run.revealed_opponents || []).includes(id)) return true;
      try {
        await command("reveal-opponent", id);
        renderRoutes();
        return true;
      } catch (e) {
        toast(e.message);
        return false;
      }
    },
    command: (name, value) => command(name, value),
    toast,
    redraw: () => {
      if (screen === "routes" && state.run) renderRoutes();
    },
  });
  addModProblems(await startRouteScreenMods(list));
}

// Shows pending achievement notices from the profile as toasts and clears them in Python.
async function notices() {
  const list = state.profile.achievement_notices || [];
  if (list.length) {
    await command("notices");
    list.forEach((achievement) =>
      toast(
        "Achievement complete: " +
          achievement.name +
          " — " +
          achievement.reward,
      ),
    );
  }
}

let sfxStopTimer;

// Points the shared sound-effect element at a new file (stopping what it was playing).
function setDuelSound(url) {
  clearTimeout(sfxStopTimer);
  sfx.pause();
  sfx.src = assetURL(url);
  sfx.load();
}

// Plays the coin-ring click when a menu entry is selected, at the Menu volume.
function menuSelectionSound() {
  if (!state.settings.menu || document.hidden) return;
  menuSfx.pause();
  menuSfx.src = assetURL("assets/sfx/menu-coin-ring.wav");
  balancedVolume(menuSfx, state.settings.menu / 100);
  menuSfx.play().catch(() => {});
}

// Plays the generic flip / activate / coin sound for interface actions (major = activation, purchase = coin).
function effect(major = false, purchase = false) {
  if (!state?.settings?.sound || document.hidden) return;
  setDuelSound(
    "sound/" +
      (major ? "activate.wav" : purchase ? "coinflip.wav" : "flip.wav"),
  );
  balancedVolume(
    sfx,
    state.settings.sound / 100,
    major ? 1 : purchase ? 0.85 : 0.65,
  );
  sfx.play().catch(() => {});
}

// Single-element fallback where Web Audio is unavailable; each sound replaces the last.
function singleDuelSound(name, gain = 0.3, duration = 0) {
  if (!state.settings.sound || document.hidden) return;
  setDuelSound(duelSoundPath(name));
  balancedVolume(
    sfx,
    state.settings.sound / 100,
    Math.max(0.5, Math.min(1, gain / 0.3)),
  );
  sfx.play().catch(() => {});
  if (duration) {
    sfxStopTimer = setTimeout(() => sfx.pause(), duration);
  }
}

// Duel sounds overlap and are trimmed to their animations (duel-sfx.js).
const duelSfx = createDuelSounds(
  () => (audioSuspended ? 0 : (state?.settings?.sound || 0) / 100),
  singleDuelSound,
);

// Plays a named duel sound effect (volume gain, optional length in ms); sounds may overlap (duel-sfx.js).
function duelSound(name, gain = 0.3, duration = 0) {
  duelSfx.play(name, gain, duration ? { duration: duration / 1000 } : {});
}

// Per duel engine: the music a summoned monster started (code = the monster's card id).
const summonMusic = new WeakMap();

// itch Nov 30b: with Legendary Monster Music off (Settings → Effects) no summon theme starts and the duel track plays on
// untouched; turning it off mid-duel brings the duel track back the next time the duel screen draws.
// 50K survey, Dec 10: the theme used to play for the rest of the duel. It now lasts while a copy of the monster whose
// cut-in started it is on the field; once the field has shown it and it is gone, the duel music comes back.
function summonTrack(name, code) {
  if (engine && effectOn("summonMusic")) {
    summonMusic.set(engine, { name, code, seen: false });
    track(name);
  }
}
// True while a monster with this card id is on either player's monster zone.
const onField = (code) =>
  (snapshot?.players || []).some((player) =>
    (player?.monsters || []).some((monster) => monster?.code === code),
  );
// The summon-triggered track to play now, or undefined once its monster has left the field.
function activeSummonMusic() {
  const entry =
    engine && effectOn("summonMusic") ? summonMusic.get(engine) : undefined;
  if (!entry) return undefined;
  if (entry.code == null || onField(entry.code)) {
    entry.seen = true;
    return entry.name;
  }
  // Not shown yet: the cue plays before the field redraws with the new monster.
  if (!entry.seen) return entry.name;
  summonMusic.delete(engine);
  return undefined;
}

const slotTick = new Audio("sound/draw.wav");

// Tick sound of the shop reroll / pack slot-machine animation.
function slotTickSound() {
  if (!state.settings.sound || document.hidden) return;
  slotTick.pause();
  slotTick.currentTime = 0;
  balancedVolume(slotTick, state.settings.sound / 100, 0.5);
  slotTick.play().catch(() => {});
}

// Stops the slot tick sound when the tab is hidden.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) slotTick.pause();
});

// Finisher voice lines, the reroll reel loop and the tally coins (juice.js), at the game's balanced loudness.
const juiceVoices = Array.from({ length: 3 }, () => new Audio());
let juiceVoiceIndex = 0;
juice.setJuiceSound(
  (path, { loop = false, gain = 1, voice: spoken = false } = {}) => {
    const level = spoken ? state?.settings?.voice : state?.settings?.sound;
    if (!level || document.hidden) return null;
    const voice = juiceVoices[juiceVoiceIndex++ % juiceVoices.length];
    voice.pause();
    voice.loop = loop;
    voice.src = assetURL(path);
    voice.load();
    balancedVolume(voice, level / 100, gain);
    voice.play().catch(() => {});
    return voice;
  },
);
// Stops voice lines when the tab is hidden.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) for (const voice of juiceVoices) voice.pause();
});

let musicContext = "",
  previousTrack = {};

// Decides which track belongs to the current screen (previews, gallery, duel, boss, title ...).
function screenMusic() {
  if (musicPreview) return musicPreview;
  if (screen === "mod-page") return currentPage()?.music || "title";
  if (screen === "gallery" && galleryTrack) return galleryTrack;
  if (screen === "duel-bets") return duelBetsMusic();
  if (screen === "duel" || screen === "cpu") {
    if (screen === "cpu") return "duel";
    // A mod's monster track (music.json "monsters", Dec 23) while that monster is face-up; Legendary Monster Music off
    // (Settings › Effects) keeps the duel track.
    const monsterTrack =
      effectOn("summonMusic") &&
      modMonsterMusic(
        snapshot?.players,
        (code) => card(code)?.name,
        musicContext,
      );
    if (monsterTrack) return monsterTrack;
    if (activeSummonMusic()) return activeSummonMusic();
    if ((state.run?.encore_active && !snapshot?.tag) || snapshot?.tag?.pvp)
      return "champion";
    const run = snapshot?.tag ? tagUI?.view?.run : state.run;
    const opponent = snapshot?.tag
      ? activeTagCharacters(content, tagUI.view, snapshot.tag)[1]
      : content.characters[run?.opponent];
    // has: the track still exists (a saved pick may name a removed track). yours / mine: the player's music picks for
    // their duelist and for this opponent. bossDuel: every third duel (round 2, 5, 8 ..., counted from 0).
    const has = (id) =>
        !!id && (content.soundtrack || []).some((track) => track.id === id),
      yours = state.settings?.characterMusic?.[run?.character],
      mine = state.settings?.opponentMusic?.[musicKey(opponent)];
    const bossDuel = !!run && isBossRound(run);
    if (!bossDuel || !effectOn("bossMusic")) {
      if (has(yours)) return yours;
      if (has(mine)) return mine;
    }
    if (bossDuel && !effectOn("bossMusic")) return "duel";
    if (!bossDuel && screenPicks("duel")) return "duel";
    return (
      modDuelMusic(
        content,
        snapshot?.tag ? null : run?.opponent,
        run?.character,
        bossDuel,
        opponent,
      ) || duelTheme(opponent?.name)
    );
  }
  if (screen === "ending")
    return state.run?.stage === "complete" ? "victory" : "defeat";
  if (screen === "characters") return "characters";
  if (screen === "routes") return isBossRound(state.run) ? "boss" : "draft";
  if (screen === "draft") return "draft";
  if (screen === "shop") return state.run?.cursed_offer ? "boss" : "shop";
  if (screen === "settings") return musicContext || "title";
  if (
    screen === "tag" &&
    tagUI?.view?.phase === "draft" &&
    tagUI.tab !== "deck" &&
    (tagUI.view.run.round + 1) % 3 === 0
  )
    return "boss";
  if (screen === "tag")
    return tagUI?.view?.phase === "shop"
      ? "shop"
      : tagUI?.view?.phase === "complete"
        ? "victory"
        : tagUI?.view?.phase === "gameover"
          ? "defeat"
          : tagUI?.view?.phase === "draft"
            ? "draft"
            : "characters";
  return "title";
}

let rewardMusic = false;

// 50K survey, Dec 10: changing screens cut the song and started the next one from the top. A screen whose playlist holds the
// song already playing now keeps it, and a new song fades in after the old one fades out (0.35 s + 0.5 s; the end of a
// song, a Gallery preview and muted music still switch at once). The fade only scales the music slider's volume.
let currentPick = "",
  musicLevel = 1,
  musicFade = 0;
function fadeMusic(to, ms, done) {
  cancelAnimationFrame(musicFade);
  const from = musicLevel,
    start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    musicLevel = from + (to - from) * t;
    balancedVolume(
      music,
      ((state?.settings?.music ?? 0) / 100) * Math.max(0.01, musicLevel),
    );
    if (t < 1) musicFade = requestAnimationFrame(step);
    else done?.();
  };
  musicFade = requestAnimationFrame(step);
}
// Starts or switches the music element to the named playlist track; advance moves to the next song of that playlist.
function track(name, advance = false) {
  const set = state?.settings;
  setMasterVolume(set?.master ?? 100);
  if (set)
    setAudioSilent(
      !(set.master ?? 100) ||
        !["music", "sound", "voice", "menu"].some(
          (volumeKey) => Number(set[volumeKey]) > 0,
        ),
    );
  if (rewardMusic) name = "packs";
  if (name !== musicContext || advance) {
    musicContext = name;
    const all = screenPicks(name) || playlists[name] || [name];
    if (!advance && currentPick && all.includes(currentPick) && !music.ended)
      previousTrack[name] = currentPick;
    else {
      const alternatives = all.filter((x) => x !== previousTrack[name]),
        choices = alternatives.length ? alternatives : all;
      const pick = choices[Math.floor(Math.random() * choices.length)];
      previousTrack[name] = pick;
      currentPick = pick;
      const src = assetURL(
          modTrackPath(pick) || "assets/music/" + pick + ".m4a",
        ),
        swap = () => {
          music.src = src;
          music.load();
        };
      if (
        !advance &&
        !musicPreview &&
        state.settings.music &&
        !music.paused &&
        music.currentTime > 1
      )
        fadeMusic(0, 350, () => {
          swap();
          musicLevel = 0;
          balancedVolume(music, (state.settings.music / 100) * 0.01);
          if (musicPlays()) music.play().catch(() => {});
          fadeMusic(1, 500);
        });
      else {
        cancelAnimationFrame(musicFade);
        musicLevel = 1;
        swap();
      }
    }
  }
  balancedVolume(
    music,
    (state.settings.music / 100) * Math.max(0.01, musicLevel),
  );
  if (musicPlays()) music.play().catch(() => {});
  else music.pause();
}

music.loop = false;
music.addEventListener("ended", () => track(musicContext, true));

// Recover interrupted playback without allocating new players or resetting an active song.

let musicRecoveryAt = 0;

// Restarts music after the browser suspended audio (tab hidden, phone call); no-op when music is off.
function recoverMusic() {
  if (!state || !musicPlays() || document.hidden || !musicContext) return;

  resumeBalancedAudio();

  if (music.error) {
    if (Date.now() - musicRecoveryAt < 10000) return;
    musicRecoveryAt = Date.now();
    music.load();
  }

  if (music.paused) music.play().catch(() => {});
}

// Music can stop when the browser suspends audio (tab switch, phone call); these events and a 10 s timer start it again.
window.addEventListener("pageshow", recoverMusic);
window.addEventListener("focus", recoverMusic);

music.addEventListener("canplay", recoverMusic);
setInterval(recoverMusic, 10000);

const packVoices = new Set(),
  packVoicePool = Array.from({ length: 4 }, () => new Audio());

// Stops and releases every pack-opening voice/sound that is still playing.
function stopPackSounds() {
  for (const voice of packVoices) {
    voice.pause();
    voice.removeAttribute("src");
    voice.load();
  }
  packVoices.clear();
}

// Plays a pack-opening sound by name ('purchase' uses the coin sounds).
function packSound(name) {
  if (name === "purchase") {
    purchaseCoins();
    return;
  }

  if (!state.settings.sound || document.hidden) return;

  const url = [
    "card-reveal",
    "pack-rustle",
    "rare-shimmer",
    "negation",
  ].includes(name)
    ? "assets/sfx/" + name + ".wav"
    : name === "flip"
      ? "sound/flip.wav"
      : "assets/sfx/" + name + ".mp3";

  const voice =
    packVoicePool.find((voice) => !packVoices.has(voice)) ||
    packVoicePool.find(
      (voice) => !originalAssetPath(voice.src).includes("pack-rare"),
    ) ||
    packVoicePool[0];

  voice.pause();
  voice.src = assetURL(url);
  voice.load();
  balancedVolume(
    voice,
    state.settings.sound / 100,
    name === "rare-shimmer" ? 0.7 : 0.9,
  );

  voice.playbackRate = name === "flip" ? 0.95 + Math.random() * 0.16 : 1;
  packVoices.add(voice);

  voice.onended = () => packVoices.delete(voice);
  voice.onerror = () => packVoices.delete(voice);

  voice.play().catch(() => {
    if (voice.paused) packVoices.delete(voice);
  });
}

let audioSuspended = false,
  galleryPaused = false,
  packPresentation = false;
// False with Music at 0%, while the page is hidden and while the Gallery's player is paused.
const musicPlays = () =>
  !!state.settings.music && !audioSuspended && !galleryPaused;

configureCounterAudio(() =>
  audioSuspended ? 0 : (state?.settings?.sound || 0) / 100,
);

window.suspendAudio = () => {
  stopUISounds();
  stopPurchaseCoins();
  stopCounterAudio();
  audioSuspended = true;
  music.pause();
  sfx.pause();
  duelSfx.stopAll();
  menuSfx.pause();
  stopPackSounds();
  stopCoinSounds();
};
window.resumeAudio = () => {
  audioSuspended = false;
  if (state) track(packPresentation ? "packs" : screenMusic());
};

// Suspends audio when the page is hidden and resumes it on return; the first press or key restarts music that is paused.
document.addEventListener("visibilitychange", () =>
  document.hidden ? window.suspendAudio() : window.resumeAudio(),
);

window.addEventListener("pageshow", () => window.resumeAudio());

for (const event of ["pointerdown", "keydown"])
  document.addEventListener(
    event,
    () => {
      if (state && !audioSuspended && music.paused)
        track(packPresentation ? "packs" : screenMusic());
    },
    { capture: true },
  );

// Cheat mode (testing code "wieniehutjunior", user 2026-11-28): solo runs, and only the host in Tag Duels.
// Only inside a run and its own screens (user, 2026-11-29): deck editor, shop, route choice, duel, run end; never
// Collection, Settings, the title screen or other menus.
const CHEAT_SCREENS = new Set([
  "draft",
  "shop",
  "routes",
  "duel",
  "ending",
  "tag",
]);
// Whether the cheat panel button shows: cheat mode on, a screen that allows it, and (in Tag rooms) the host seat.
function cheatVisible() {
  if (!cheatModeOn(state?.profile) || cpuViewer || !CHEAT_SCREENS.has(screen))
    return false;
  // No cheat menu in Draft Duels (user, 2026-12-23), as in Quick Match rooms.
  if (tagUI instanceof DraftUI) return false;
  if (snapshot?.tag || tagUI?.session)
    return (
      !tagUI?.quickRoom &&
      !!tagUI?.view?.run &&
      (tagUI?.session?.seat ?? tagUI?.session?.peer?.seat ?? 0) === 0
    );
  return !!state?.run;
}
// Opens the cheat panel window for the solo run, a Tag room or the open duel.
function openCheatPanel() {
  if (tagUI instanceof DraftUI) return;
  const tag = !!(snapshot?.tag || tagUI?.session),
    run = tag ? tagUI?.view?.run : state.run,
    duel =
      screen === "duel" && (engine || snapshot)
        ? { lp: (snapshot?.tag ? snapshot.lp : engine?.lp) || snapshot?.lp }
        : null;
  dialog(
    "Cheat mode",
    cheatPanel({ content, run, duel, tag, copiesNow: cheatCopies }),
  );
  modal.classList.add("cheat-modal");
  wireCheatPanel(
    modal,
    () =>
      (cheatCardNames ??= [
        ...new Set(content.cards.map((cardInfo) => cardInfo.name)),
      ]),
  );
}
let cheatCardNames = null;
// Cheat mode actions use the room tool's action shapes (room-admin.js). Solo: duel changes through engine.adminApply,
// run changes through the backend's cheat-run action. Tag host: TagSession.admin, which keeps the guest in step.
let cheatCopies = 1;
// Card id for an exact (case-insensitive) card name typed in the cheat panel.
const cheatCardId = (name) => {
  const wanted = String(name || "")
    .trim()
    .toLowerCase();
  return (
    content.cards.find((cardInfo) => cardInfo.name.toLowerCase() === wanted) ||
    {}
  ).id;
};
// Runs one cheat-panel action: solo runs go through the backend, Tag rooms through the room admin messages.
async function cheatAct(raw) {
  if (tagUI instanceof DraftUI) return;
  try {
    const act = adminAction(raw),
      tag = !!(snapshot?.tag || tagUI?.session);
    // No cheats in Quick Match rooms (user, 2026-12-10); the C button is hidden there too (cheatVisible).
    if (tag && tagUI?.quickRoom)
      throw Error("Cheat mode is off in Quick Match rooms.");
    if (tag) {
      const result = await tagUI.session.admin(act);
      if (result && !result.ok) throw Error(result.error || "Not applied.");
    } else if (isDuelAdmin(act)) {
      if (screen !== "duel" || !engine || engine.finished)
        throw Error("Start a duel first.");
      engine.adminApply({
        kind: act.kind,
        side: act.side,
        amount: act.amount,
        code: act.code,
      });
      render();
      await command("cheat-run", { kind: "mark" });
    } else await command("cheat-run", act);
    openCheatPanel();
    return true;
  } catch (error) {
    toast(error?.message || String(error));
    return false;
  }
}
// Reads a numeric field (coins, LP, round ...) from the run being cheated on.
function cheatRunValue(field) {
  const tag = !!(snapshot?.tag || tagUI?.session),
    run = tag ? tagUI?.view?.run : state.run;
  return Number(run?.[field]) || 0;
}
modal.addEventListener("close", () => modal.classList.remove("cheat-modal"));
// The standard page frame of non-duel screens: header with title and tools, body, written to #app.
function shell(title, body, tools = "", cls = "") {
  const slots =
      screen === "draft" && state.run && !fixedDeck(state.run, character()),
    copy = runSnapshotButton();
  app.innerHTML = `<div class="page ${cls}${slots ? " has-deck-slots" : ""}${copy ? " has-run-snapshot" : ""}"><header><h2>${title}</h2><div class="tools">${tools}${copy}${slots ? btn("Saved decks", "deck-slots") : ""}${screen === "draft" || screen === "routes" ? btn(relicEyeIcon, "relic-ledger", 'aria-label="Relics" title="Relics"', "navigation-icon-button") : ""}${cheatVisible() ? cheatButton() : ""}${lookupOnScreen() ? lookupButton("header-lookup navigation-icon-button") : ""}${screen === "settings" ? "" : btn("Settings", "settings")}${btn('<svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg><span class="main-menu-label">Main menu</span>', "title", 'aria-label="Main menu" title="Main menu"', "navigation-icon-button main-menu-button")}</div></header>${body}</div>`;
}
// The X says "Main menu" on wide landscape screens (Discord UI notes, Dec 20: in the shop it read as "exit the shop" and
// in the deck editor as "close the filters"). Phones keep the bare X.

// Copy snapshot (SoulSuma's dual-screen patch, Dec 15 2026) on solo draft, shop and routes: an icon like its neighbours.
// As a text button it squeezed the title to nothing on portrait phones (412 px: "Build your deck" over the LP).
// Only while dual screens runs (Discord Dec 16: on a phone the button looked like a stray extra; the second screen has its own).
function runSnapshotButton() {
  return dualActive &&
    ["draft", "shop", "routes"].includes(screen) &&
    !tagUI &&
    !sandbox &&
    !lesson
    ? `<button type="button" class="navigation-icon-button" data-copy-run-snapshot aria-label="Copy snapshot" title="Copy snapshot"><svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="8.5" y="8.5" width="11.5" height="12.5" rx="1.8"/><path d="M15.5 8.5V5.3a1.8 1.8 0 0 0-1.8-1.8H5.8A1.8 1.8 0 0 0 4 5.3v9.9A1.8 1.8 0 0 0 5.8 17h2.7"/></svg></button>`
    : "";
}

let inspectParent = null;

// An inspection modal suspends local duel progression until it is dismissed.

const inspectionWaiters = new Set(),
  inspectionAnimations = new Set(),
  inspectionDelays = new Set();

// True when duel timers must wait: tab hidden (if the setting pauses) or a card inspection window is open.
function inspectionPaused() {
  return (
    screen === "duel" &&
    ((!tagUI && document.hidden && state.settings.pauseWhenHidden !== false) ||
      (modal.open &&
        (modal.dataset.duelOptionsPause === "1" ||
          modal.classList.contains("card-inspect-modal") ||
          !!modal.querySelector(".duel-log,.log-cards,.pile-inspection"))))
  );
}

document.addEventListener("visibilitychange", syncInspectionPause);

// With "pause when hidden" off, jumps running one-shot animations to their end while the tab is hidden.
function finishBackgroundAnimations() {
  if (
    screen !== "duel" ||
    tagUI ||
    !document.hidden ||
    state.settings.pauseWhenHidden !== false ||
    inspectionPaused()
  )
    return;
  for (const animation of document.getAnimations())
    if (
      !modal.contains(animation.effect?.target) &&
      animation.effect?.getTiming?.().iterations !== Infinity
    ) {
      try {
        animation.finish();
      } catch {}
    }
}

let backgroundAnimationTimer = null;

// Starts/stops the interval that calls finishBackgroundAnimations() while hidden.
function syncBackgroundAnimations() {
  clearInterval(backgroundAnimationTimer);
  backgroundAnimationTimer = null;
  finishBackgroundAnimations();
  if (
    screen === "duel" &&
    !tagUI &&
    document.hidden &&
    state.settings.pauseWhenHidden === false
  )
    backgroundAnimationTimer = setInterval(finishBackgroundAnimations, 250);
}

// syncInspectionPause handles visibility and settings together; avoid duplicate timers.
// Promise that resolves when inspection pause ends (immediately when not paused).

function waitForInspection() {
  return inspectionPaused()
    ? new Promise((resolve) => inspectionWaiters.add(resolve))
    : Promise.resolve();
}

// A setTimeout promise for duel pacing that freezes while inspection pauses the duel.
function duelDelay(milliseconds) {
  return new Promise((resolve) => {
    const delay = {
      remaining: milliseconds,
      timer: null,
      started: 0,
      start() {
        this.started = performance.now();
        this.timer = setTimeout(() => {
          inspectionDelays.delete(this);
          resolve();
        }, this.remaining);
      },
      stop() {
        if (this.timer !== null) {
          clearTimeout(this.timer);
          this.timer = null;
          this.remaining = Math.max(
            0,
            this.remaining - (performance.now() - this.started),
          );
        }
      },
    };

    inspectionDelays.add(delay);
    if (!inspectionPaused()) delay.start();
  });
}

// A WebView that stops drawing can leave an animation's .finished pending forever, which froze
// duels (flag bb515e22). Each wait gets a deadline that pauses with the inspection pause.
function capWait(promise, milliseconds) {
  let done = false;
  const settled = Promise.resolve(promise)
    .catch(() => {})
    .then(() => {
      done = true;
    });
  return Promise.race([
    settled,
    duelDelay(milliseconds).then(() => {
      done = true;
    }),
  ]);
}
// Resolves when a Web Animation has finished (or after its end time plus margin ms, whichever is first).
function animationSettled(animation, margin = 1500) {
  if (!animation?.finished) return Promise.resolve();
  let end = 4000;
  try {
    const endTime = animation.effect?.getComputedTiming?.().endTime;
    if (Number.isFinite(endTime)) end = endTime;
  } catch {}
  const rate = Math.abs(animation.playbackRate || 1) || 1;
  let done = false;
  const settled = animation.finished
    .catch(() => {})
    .then(() => {
      done = true;
    });
  return Promise.race([
    settled,
    duelDelay(Math.min(15000, end / rate + margin)).then(() => {
      if (done) return;
      done = true;
      try {
        animation.finish();
      } catch {}
    }),
  ]);
}

// Applies pause/resume to timers, CPU turns and animations whenever inspection or visibility changes.
function syncInspectionPause() {
  syncBackgroundAnimations();

  if (inspectionPaused()) {
    clearTimeout(aiTimer);

    for (const delay of inspectionDelays) delay.stop();

    for (const animation of document.getAnimations())
      if (
        animation.playState === "running" &&
        animation.effect?.target &&
        !modal.contains(animation.effect.target)
      ) {
        inspectionAnimations.add(animation);
        animation.pause();
      }

    return;
  }

  for (const delay of inspectionDelays) if (delay.timer === null) delay.start();

  for (const animation of inspectionAnimations)
    if (animation.playState === "paused") animation.play();

  inspectionAnimations.clear();

  for (const resolve of inspectionWaiters) resolve();

  inspectionWaiters.clear();

  if (screen === "duel" && !busy) scheduleAI();
}

// Removes the reward overlay (the pack/reward sub-window) from the modal and restores focus.
function closeRewardOverlay() {
  const overlay = modal.querySelector(".reward-overlay");
  if (!overlay) return;
  const focus = overlay.returnFocus;
  overlay.remove();
  focus?.focus?.({ preventScroll: true });
}

// Shows a reward sub-window inside the open modal, above the dialog beneath it.
function showRewardOverlay(title, body) {
  closeRewardOverlay();
  const overlay = document.createElement("section");
  overlay.className = "reward-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", title);
  overlay.returnFocus = document.activeElement;
  overlay.innerHTML = `<header><h2>${esc(title)}</h2><button data-do="reward-overlay-close" aria-label="Close ${esc(title)}" title="Close">×</button></header>${body}`;
  modal.append(overlay);
  overlay.querySelector("button")?.focus({ preventScroll: true });
}

// A required choice (Relic Picker, Card Picker, Lucky Loot, Golden Card Sleeve, Copycat Mirror...) marks #modal so Close
// and Esc leave it open. Discord, Princess, Dec 14 (Windows, endless run): a card window opened from such a choice and the
// "Your pack pulls" window shown over one kept that mark, so their Close did nothing. A new window now takes the mark off
// the one it replaces; going back to that window (closeDialog's inspectParent) puts it back. The choice functions wait
// for #modal to close and offer the choice again, so a choice a later window replaced is not lost.
const REQUIRED_CLASSES = ["relic-choice-modal", "golden-choice-modal"],
  requiredWindows = new WeakMap();
function parkRequired() {
  if (!modal.dataset.goldenRequired) return;
  const first = modal.firstChild;
  if (first)
    requiredWindows.set(
      first,
      REQUIRED_CLASSES.filter((c) => modal.classList.contains(c)),
    );
  delete modal.dataset.goldenRequired;
  modal.classList.remove(...REQUIRED_CLASSES);
}
function restoreRequired(nodes) {
  const kept = nodes?.[0] && requiredWindows.get(nodes[0]);
  if (!kept) return;
  modal.dataset.goldenRequired = "true";
  modal.classList.add(...kept);
}
// Closes the topmost window: card art, reward overlay, or the #modal dialog (with its focus and chain-state cleanup).
function closeDialog() {
  if (closeCardArt()) return;
  if (modal.querySelector(".reward-overlay")) {
    closeRewardOverlay();
    return;
  }
  const preview = modal.querySelector(".deck-preview-overlay");
  if (preview) {
    preview.closePreview();
    return;
  }
  if (!inspectParent && closeChoicePeek(modal)) return;
  if (!inspectParent && modal.dataset.goldenRequired) return;
  if (modal.querySelector(".reward-tally")) {
    showRewardSlots();
    return;
  }
  if (modal.querySelector(".reward-screen")) {
    action("reward-accept");
    return;
  }
  if (inspectParent) {
    playUISound("window-close");
    const previous = inspectParent;
    inspectParent = previous.parent || null;
    modal.replaceChildren(...previous.nodes);
    restoreRequired(previous.nodes);
    modal.classList.toggle(
      "card-inspect-modal",
      !!modal.querySelector(".inspect"),
    );
    modal.scrollTop = previous.scroll;
    previous.focus?.focus?.({ preventScroll: true });
    sizeModalViewport();
    syncModalChain();
    syncInspectionPause();
    if (!inspectParent && packsUnderModal) raisePacksAgain();
    return;
  }
  modal.close();
}

// Escape key on a window: closes the reward sub-window first when one is open.
modal.addEventListener("cancel", (event) => {
  if (modal.querySelector(".reward-overlay")) {
    event.preventDefault();
    closeRewardOverlay();
    return;
  }
  if (inspectParent) {
    event.preventDefault();
    closeDialog();
    return;
  }
  if (closeChoicePeek(modal)) {
    event.preventDefault();
    return;
  }
  if (
    modal.dataset.goldenRequired ||
    modal.querySelector(".reward-screen,.reward-tally")
  ) {
    event.preventDefault();
    return;
  }
});
// Tapping outside a window closes it when it has a Close button (Discord, Nov 15: reaching the corner was awkward).
// The click lands on the dialog itself, outside its box; reward and choice windows without Close are left alone.
// itch Dec 10 (Xer7: the survey "closed on me" while typing): a press that began inside the window (selecting text and
// letting go outside it) is not an outside tap, and a window with typed text in a text box never closes this way.
let modalPressInside = false;
// True if a pointer event landed inside the dialog's box (outside = a click on the backdrop).
const insideModalBox = (event) => {
  const box = modal.getBoundingClientRect();
  return (
    event.clientX >= box.left &&
    event.clientX <= box.right &&
    event.clientY >= box.top &&
    event.clientY <= box.bottom
  );
};
// Remembers whether a press began inside the window box, so a drag that ends on the backdrop does not close it.
modal.addEventListener(
  "pointerdown",
  (event) => {
    modalPressInside = event.target !== modal || insideModalBox(event);
  },
  true,
);
installHoldButtons();
// A click on the backdrop (outside the box) closes the window.
modal.addEventListener("click", (event) => {
  const pressInside = modalPressInside;
  modalPressInside = false;
  if (event.target !== modal || pressInside || insideModalBox(event)) return;
  if (
    [...modal.querySelectorAll("textarea")].some((textarea) =>
      textarea.value.trim(),
    )
  )
    return;
  const close = modal.querySelector(':scope>.modal-head [data-do="close"]');
  if (close && !close.disabled) close.click();
});

// A pack opening can show over a window that is still open: in Tag over the reward screen, DNA Rewrite's Type window or
// any window the teammate's purchase finds open, in solo over a purchases list. A modal dialog opened later covers #modal,
// and showModal cannot raise a dialog that is already open, so a card inspected from the pack opened under it (Discord,
// Onre64, 2026-11-22: Absolute Random's pack in Tag). Reopening raises a dialog; the close event that fires is swallowed,
// so nothing takes it for the window closing.
let raisingModal = 0,
  packsUnderModal = null;
// Capture-phase 'close' handler: the close that raiseModal() causes is swallowed so the close clean-up below does not run.
modal.addEventListener(
  "close",
  (e) => {
    if (raisingModal) {
      raisingModal--;
      e.stopImmediatePropagation();
      return;
    }
    packsUnderModal = null;
  },
  { capture: true },
);
// Closes and reopens the #modal so it is on top of other top-layer elements (the pack theatre).
function raiseModal() {
  if (!modal.open) return;
  const scroll = modal.scrollTop;
  raisingModal++;
  modal.close();
  modal.showModal();
  modal.scrollTop = scroll;
}
// Opens a card inspection from the pack theatre and keeps the packs window beneath it.
function inspectFromPacks(id) {
  const theatre = document.querySelector("dialog.pack-theatre[open]"),
    covered = !!theatre && modal.open;
  inspect(id);
  if (covered && modal.open && inspectParent) {
    raiseModal();
    packsUnderModal = theatre;
  }
}
// Back from that card to the window it covered: the pack opening goes on top again.
function raisePacksAgain() {
  const theatre = packsUnderModal;
  packsUnderModal = null;
  if (theatre?.open) {
    theatre.close();
    theatre.showModal();
  }
}
// Window closed for good: clears the duel-options pause flag, plays the close sound and resumes the duel.
modal.addEventListener("close", () => {
  if (modal.open) return;
  document.body.classList.remove("reward-tally-open", "settings-dialog-open");
  delete modal.dataset.duelOptionsPause;
  playUISound("window-close");
  inspectParent = null;
  modal.classList.remove("run-card-modal");
  setTimeout(() => {
    if (!modal.open)
      modal.classList.remove("card-inspect-modal", "duel-settings-dock");
  }, 260);
  viewedRun = null;
  juice.stopRewardText();
  syncInspectionPause();
});

let floatingChainControl = null;

// Shows a floating copy of the chain toggle above the modal while a duel dialog is open.
function syncModalChain() {
  const original = document.getElementById("chain-toggle");

  if (screen !== "duel" || !original) {
    floatingChainControl?.remove();
    floatingChainControl = null;
    return;
  }

  const rect = pageRect(original);

  // Recreating this filtered button on every snapshot makes Android flash its layer.

  // Retain the image and button, including while moving into/out of a modal.

  const copy = (floatingChainControl ??= original.cloneNode(true));

  copy.removeAttribute("id");

  const className = original.className + " floating-chain-control";

  if (copy.className !== className) copy.className = className;

  for (const name of ["aria-label", "aria-pressed", "title"]) {
    const value = original.getAttribute(name);

    if (copy.getAttribute(name) !== value) {
      if (value === null) copy.removeAttribute(name);
      else copy.setAttribute(name, value);
    }
  }

  const label = original.querySelector("span")?.textContent,
    span = copy.querySelector("span");

  if (span && span.textContent !== label) span.textContent = label;

  // When the button would cover a duel prompt's choices (phone portrait), it moves just below the prompt, kept off Options.
  // A selection window's ✓ and ✕ sit under its prompt (Discord Dec 13: with a large UI Scale the button covered Omni
  // Banishment's ✕). The button tries below the prompt, then below the whole window, and takes the first place clear of
  // the window's controls and of Log and Options; with neither it is hidden until the prompt is answered. Field selections
  // (cards chosen on or off the field) count as prompts too.
  let top = rect.top,
    covers = false;
  const prompt = [
      ...app.querySelectorAll(
        ".duel .prompt,.duel .field-selection:not(.field-hint)",
      ),
    ].find((element) => element.checkVisibility()),
    box = prompt?.closest(".selection-dialog") || prompt;
  // True when rect a overlaps the band from t to t + h within the button's left and right edges (r).
  const hits = (a, bandTop, bandHeight) =>
      a.bottom > a.top &&
      a.left < rect.right &&
      a.right > rect.left &&
      a.top < bandTop + bandHeight &&
      a.bottom > bandTop,
    controls = box
      ? [...box.querySelectorAll("button,input,[data-target],[data-response]")]
      : [];
  // Only the part of a control that shows: cards scrolled out of the prompt's card grid do not count.
  const shown = (el) => {
    let a = pageRect(el);
    for (const c of [
      el.parentElement?.closest(".cardgrid"),
      el.closest(".prompt"),
    ])
      if (c) {
        const b = pageRect(c);
        a = {
          left: Math.max(a.left, b.left),
          right: Math.min(a.right, b.right),
          top: Math.max(a.top, b.top),
          bottom: Math.min(a.bottom, b.bottom),
        };
      }
    return a;
  };
  if (controls.some((el) => hits(shown(el), rect.top, rect.height))) {
    // Only the middle of Log and Options counts: the button may overlap their edge as long as they stay tappable.
    const inner = (a) => {
      const x = (a.left + a.right) / 2,
        y = (a.top + a.bottom) / 2;
      return { left: x - 8, right: x + 8, top: y - 8, bottom: y + 8 };
    };
    const optionsEl = app.querySelector('[data-do="duel-options"]'),
      options = optionsEl && inner(pageRect(optionsEl)),
      tools = [...app.querySelectorAll(".duel-tools button")]
        .filter((b) => b !== original && b.checkVisibility())
        .map((b) => inner(pageRect(b)));
    const below = (promptRect) => {
      let t = promptRect.bottom + 4;
      if (options && hits(options, t, rect.height))
        t = Math.max(promptRect.bottom, options.top - 4 - rect.height);
      return Math.min(t, pageHeight() - rect.height);
    };
    const clear = (t) =>
      !controls.some((el) => hits(shown(el), t, rect.height)) &&
      !tools.some((b) => hits(b, t, rect.height));
    const place = [...new Set([prompt, box])]
      .map((el) => below(pageRect(el)))
      .find(clear);
    if (place === undefined) covers = true;
    else top = place;
  }

  const styles = {
    position: "fixed",
    left: rect.left + "px",
    top: top + "px",
    width: rect.width + "px",
    height: rect.height + "px",
    margin: "0px",
    zIndex: "1000",
    visibility: covers ? "hidden" : "visible",
  };

  for (const [name, value] of Object.entries(styles))
    if (copy.style[name] !== value) copy.style[name] = value;

  const parent = modal.open ? modal : document.body;

  if (copy.parentNode !== parent) parent.append(copy);
}

// Keeps the floating chain toggle in step with the page, the window and its open state.
new MutationObserver(() => syncModalChain()).observe(app, { childList: true });

// Dec 11 review (ui2): read after every resize handler. sizeModalViewport (below) sets --app-viewport-height on the same
// event and the duel's layout follows it, so a copy placed at once kept the old place: after a rotation, an unfolded phone
// or a resized window it hung over the hand (the last card at 1280x800 after 915x412, measured in headless Edge).
window.addEventListener("resize", () => requestAnimationFrame(syncModalChain));

modal.addEventListener("close", syncModalChain);

new MutationObserver(syncModalChain).observe(modal, {
  attributes: true,
  attributeFilter: ["open"],
});

// UI Scale zooms the page (display-options.js), and a zoomed CSS pixel is bigger than the window's, so the measured sizes are
// divided by the scale. Unscaled, a 150% UI Scale made the page and the card window 1.5x the window's height: the window's
// bottom, its Previous/Next row and the end of its scrolling text were off screen (deck editor card window, Discord 2026-11-20).
function sizeModalViewport() {
  const viewport = window.visualViewport,
    uiScale =
      parseFloat(
        document.documentElement.style.getPropertyValue("--ui-scale"),
      ) || 1,
    px = (size) => `${size / uiScale}px`;
  if (!viewport || Math.abs(viewport.scale - 1) < 0.01)
    document.documentElement.style.setProperty(
      "--app-viewport-height",
      `${Math.round((viewport?.height || innerHeight) / uiScale)}px`,
    );
  modal.style.setProperty(
    "--modal-viewport-height",
    px(viewport?.height || innerHeight),
  );
  modal.style.setProperty(
    "--modal-viewport-width",
    px(viewport?.width || innerWidth),
  );
  modal.style.setProperty("--modal-top", px(viewport?.offsetTop || 0));
  modal.style.setProperty("--modal-left", px(viewport?.offsetLeft || 0));
}

// Re-measure the modal's size when the UI scale, the viewport (keyboard, pinch zoom), rotation or page restore changes.
window.addEventListener("ygo-ui-scale", sizeModalViewport);
window.visualViewport?.addEventListener("resize", sizeModalViewport);
window.visualViewport?.addEventListener("scroll", sizeModalViewport);
window.addEventListener("resize", sizeModalViewport);

let viewportFrame = 0,
  viewportSettle = 0;
// Re-measures the viewport after the next frame and again shortly after (browsers report the keyboard late).
function settleViewport() {
  cancelAnimationFrame(viewportFrame);
  clearTimeout(viewportSettle);
  viewportFrame = requestAnimationFrame(() => {
    sizeModalViewport();
    viewportSettle = setTimeout(sizeModalViewport, 250);
  });
}

window.screen.orientation?.addEventListener("change", settleViewport);
window.addEventListener("orientationchange", settleViewport);
window.addEventListener("pageshow", settleViewport);
sizeModalViewport();

// Opens the shared #modal window with a title and HTML body; closing resets focus, actions and pending popups.
function dialog(title, body, showClose = true) {
  juice.stopRewardText();
  parkRequired();
  if (desktopToken && tagUI)
    desktopRPC("native-visible", false).catch(console.error);
  inspectParent = null;
  removeActions();
  modal.innerHTML = `<div class="modal-head">${title ? `<h2>${esc(title)}</h2>` : ""}${!showClose || (tagUI?.isCollector && title === "Surrender this duel?") ? "" : btn("Close", "close")}</div>${body}`;
  modal.classList.toggle(
    "card-inspect-modal",
    !!modal.querySelector(".inspect"),
  );
  modal.classList.toggle(
    "char-marks-modal",
    !!modal.querySelector(".char-marks-editor"),
  );
  // Settings opened in a duel dock beside the board instead of covering it.
  modal.classList.toggle(
    "duel-settings-dock",
    !!modal.querySelector(".duel-settings"),
  );
  document.body.classList.toggle(
    "reward-tally-open",
    !!modal.querySelector(".reward-tally"),
  );
  document.body.classList.toggle(
    "settings-dialog-open",
    !!modal.querySelector(".settings-dialog"),
  );
  cardNavAttach();
  sizeModalViewport();
  if (modal.open) modalBlocking();
  if (!modal.open) modal.showModal();
  if (supersededDialog?.isConnected) supersededNotice(); // Dec 24: the notice stays above every window
  syncModalChain();
  syncInspectionPause();
}

// Markup line of a card's type icon, type/race text and attribute.
function cardBadges(cardInfo) {
  const cardType = cardInfo.data.type,
    key =
      cardType & TYPE_SPELL
        ? "spell"
        : cardType & TYPE_TRAP
          ? "trap"
          : cardType & TYPE_FUSION
            ? "fusion"
            : cardType & TYPE_RITUAL
              ? "ritual"
              : cardType & TYPE_NORMAL
                ? "normal"
                : "effect";
  // A pixel-art badge from assets/icons/pixel.
  const icon = (name) =>
    `<img class="pixel-badge" alt="" src="assets/icons/pixel/${name}.png">`;
  return `${typeIcon(cardInfo)}${icon("type-" + key)}${esc(cardInfo.type)} · ${esc(cardInfo.race)} ${cardInfo.attribute ? "· " + icon("attribute-" + cardInfo.attribute.toLowerCase()) + esc(cardInfo.attribute) : ""}`;
}

// Relic Picker, Card Picker, Name Changer and weighted relics: required prompts, like the Golden Card Sleeve.
// The purchase is already paid for: a failed sound or effect must not cost the player their picks, packs or cards.
function paidSafely(...steps) {
  for (const step of steps)
    try {
      step();
    } catch (error) {
      console.warn("Shop presentation failed", error);
    }
}
// Opens the window for a pending relic offer (pick one of several / pick by weight) from the run state.
function showRelicChoice(run) {
  if (run.relic_offer?.options?.length)
    choiceDialog(
      run.relic_offer.title || "Relic Picker",
      ownedRelicStrip(content, run, { relicIconArt }) +
        relicOfferMarkup(content, run.relic_offer, {
          relicImage,
          relicArtwork,
          btn,
        }),
      run,
    );
  else if (run.card_picks > 0) {
    cardPick.selected = null;
    choiceDialog("Card Picker", cardPickMarkup(btn), run, { collection: true });
    refreshCardPick();
  } else if (run.weight_picks?.length)
    choiceDialog(
      content.artifacts[run.weight_picks[0]][0],
      weightPickMarkup(run.weight_picks[0], btn),
      run,
    );
  else {
    namePick.selected = null;
    choiceDialog("Name Changer", namePickMarkup(btn), run);
    refreshNamePick();
  }
  modal.dataset.goldenRequired = "true";
  modal.classList.add("relic-choice-modal");
}
// Card button for the "pick a card" relic windows: a normal card button without the inspect hook.
const pickCardButton = (id, extra, active) =>
  cardButton(id, extra, active).replace(/data-preview="[^"]*"/, "");
// Dec 23c (Discord Alex S, phone APK: wanted Related cards to see which Fusion Materials they had; dev: "good point will
// fix"): holding a card in the Card Picker (and the Set It Up / Lucky Loot choices) opens its card window, Related cards
// tab included, like holding a card in the deck editor; a right-click does it with a mouse. Close goes back to the
// picker (inspect keeps the window it covers). A tap still only selects. One timer per press, nothing while idle.
const PICK_HOLD_CARDS =
    ".card-pick-results [data-code],.relic-card-choices [data-code]",
  PICK_HOLD_MS = 500;
let pickHold = null,
  pickHoldClickUntil = 0;
const endPickHold = () => {
  if (pickHold) clearTimeout(pickHold.timer);
  pickHold = null;
};
function openPickHold(el, touch) {
  endPickHold();
  if (!el.isConnected || !modal.contains(el) || !card(+el.dataset.code)) return;
  if (touch) pickHoldClickUntil = performance.now() + 700; // the finger's lift is not a tap in the card window
  inspect(+el.dataset.code);
}
document.addEventListener(
  "pointerdown",
  (e) => {
    endPickHold();
    const el = e.target.closest?.(PICK_HOLD_CARDS);
    if (!el || e.button !== 0 || e.pointerType === "mouse") return;
    pickHold = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => openPickHold(el, true), PICK_HOLD_MS),
    };
  },
  { capture: true, passive: true },
);
document.addEventListener(
  "pointermove",
  (e) => {
    if (
      pickHold?.id === e.pointerId &&
      Math.hypot(e.clientX - pickHold.x, e.clientY - pickHold.y) > 10
    )
      endPickHold();
  },
  { passive: true },
);
for (const name of ["pointerup", "pointercancel"])
  document.addEventListener(
    name,
    (e) => {
      if (pickHold?.id === e.pointerId) endPickHold();
    },
    { passive: true },
  );
// Android's own touch-and-hold (or a mouse right-click) sends contextmenu: it opens the card window too.
document.addEventListener(
  "contextmenu",
  (e) => {
    const el = e.target.closest?.(PICK_HOLD_CARDS);
    if (!el) return;
    e.preventDefault();
    // The right-click-closes-a-card-window listener below must not close the window this opens.
    e.stopImmediatePropagation();
    const touch = !!pickHold || performance.now() - lastTouchAt < 2500;
    if (el.isConnected) openPickHold(el, touch);
  },
  true,
);
document.addEventListener(
  "click",
  (e) => {
    if (performance.now() >= pickHoldClickUntil) return;
    pickHoldClickUntil = 0;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true,
);
// The chosen card's Type line and, for monsters, its Level, ATK and DEF.
const pickedFacts = (c) =>
  `<div class="badges">${cardBadges(c)}</div>${c.data.type & TYPE_MONSTER ? `<div class="stats"><img class="genre-icon" src="assets/icons/level-star.png" alt="Level"> ${c.level} · ATK ${statText(c.atk)} / DEF ${statText(c.defense)}</div>` : ""}`;
let cardPickList = null;
// Draws the Card Picker's endless list (card-list.js) from the top: every card that fits the search and the type.
function drawCardPickList(box) {
  const cards = cardPickMatches(content);
  cardPickList?.stop();
  box.innerHTML = cardListMarkup(
    cards.length ? "" : '<p class="pick-empty">No card matches.</p>',
  );
  cardPickList = startCardList(box.querySelector(".card-list"), {
    count: cards.length,
    tile: (index) => {
      const { id } = cards[index];
      return pickCardButton(
        id,
        `data-do="card-pick-select" data-code="${id}"`,
        id === cardPick.selected,
      );
    },
  });
}
// Redraws the Card Picker after a new search, type or filter.
function refreshCardPick() {
  const box = modal.querySelector(".card-pick-results");
  if (!box) return;
  drawCardPickList(box);
  showPickedCard();
}
// Marks the chosen card in the Card Picker's list, which stays as it is, and shows its text and the confirm button.
function showPickedCard() {
  for (const tile of modal.querySelectorAll(".card-pick-results [data-code]"))
    tile.classList.toggle("selected", +tile.dataset.code === cardPick.selected);
  const picked = card(cardPick.selected),
    b = modal.querySelector('[data-do="card-pick-confirm"]');
  if (b) {
    b.disabled = !picked;
    b.textContent = picked ? `Add ${picked.name}` : "Choose a card";
  }
  const chosen = modal.querySelector(".card-pick-text");
  if (chosen) {
    chosen.innerHTML = cardPickChosen(picked, {
      image,
      facts: picked ? pickedFacts(picked) : "",
      text: displayCardText(picked?.desc || ""),
    });
    chosen.scrollTop = 0;
  }
  const filter = modal.querySelector(".pick-filter");
  if (filter) filter.innerHTML = searchButton("card-pick");
  modal
    .querySelectorAll('[data-do="card-pick-type"]')
    .forEach((x) =>
      x.classList.toggle("active", x.dataset.type === cardPick.type),
    );
}
// Same for the archetype/name-picking relic window.
function refreshNamePick() {
  const box = modal.querySelector(".name-pick-results");
  if (!box) return;
  box.innerHTML = namePickResults(content);
  const a = (content.archetypes || []).find(
      (x) => x.setcode === namePick.selected,
    ),
    b = modal.querySelector('[data-do="name-pick-confirm"]');
  if (b) {
    b.disabled = !a;
    b.textContent = a ? `Choose ${a.name}` : "Choose an archetype";
  }
}
// Closes the relic choice window and redraws the screen after a pick.
function finishRelicChoice() {
  delete modal.dataset.goldenRequired;
  modal.classList.remove("relic-choice-modal");
  modal.close();
  render();
}
// In Tag the pick goes to the room (tag_campaign.py), which holds the run. It went to the solo backend before, which
// refused it, so the required window never closed (KooriJoufu on Discord, Dec 14: a starting Relic Picker in Tag).
const choiceCommand = (a, value) =>
  tagUI ? tagUI.session.request(a, value) : command(a, value);
// Tag's draft (tag-ui.js): a starting choice relic's pick before the first duel. Only these picks; the shop asks the rest.
async function offerRelicChoices() {
  if (!pendingRelicChoice(state.run)) return;
  if (!modal.open) showRelicChoice(state.run);
  await new Promise((resolve) =>
    modal.addEventListener("close", resolve, { once: true }),
  );
  return offerRelicChoices();
}
let pickSearchTimer = 0;

// Shows the cards Doppelganger just copied (Discord, 2027-01-01): run.copied_cards (relics_dec24b.py), once per device.
const COPIES_SEEN = "ygo-copies-seen";
let copiesShown = "";
async function showCopiedCards(run) {
  const copies = run.copied_cards || [],
    key = [run.started_at, run.loop, run.round, ...copies].join(":");
  let seen = null;
  try {
    seen = localStorage.getItem(COPIES_SEEN);
  } catch {}
  if (!copies.length || seen === key || copiesShown === key) return;
  if (modal.open)
    await new Promise((resolve) =>
      modal.addEventListener("close", resolve, { once: true }),
    );
  if (copiesShown === key) return;
  copiesShown = key;
  try {
    localStorage.setItem(COPIES_SEEN, key);
  } catch {}
  dialog(
    content.artifacts.doppelganger[0],
    `<p>Copied cards added to your collection:</p><div class="cardgrid copied-cards">${copies.map((id) => cardButton(id, `data-inspect="${id}"`)).join("")}</div>`,
  );
  await new Promise((resolve) =>
    modal.addEventListener("close", resolve, { once: true }),
  );
}

// Opens whichever pending choice the run has (type choice, relic, card pick, golden card ...) one at a time.
// The Set It Up / Lucky Loot choice the backend last refused (cardChoiceKey), so it is not offered again and again.
let refusedCardChoice = null;
const cardChoiceKey = (choice) =>
  choice && `${choice.kind}:${choice.left}:${choice.cards.join(",")}`;

// The relic each card choice (pendingCardChoice) belongs to, and what its window asks.
const CARD_CHOICE_RELICS = {
  set_it_up: "cursed_set_it_up",
  lucky_loot: "lucky_loot",
  deck_master: "cursed_deck_master",
  reprint_order: "reprint_order",
};
const CARD_CHOICE_ASKS = {
  set_it_up:
    "Choose 1 card in your Deck. At the start of each Duel, it is added from your Deck to your hand.",
  lucky_loot:
    "Choose 1 card from your opponent's Deck. 3 copies of it are added to your card pool.",
  deck_master:
    "Choose 1 monster in your Deck as your Deck Master. During your 5th Standby Phase of each Duel, it is Special Summoned.",
};
async function offerGoldenCards() {
  const run = state.run;
  if (!run || run.challenge_level === -1) return;
  await showCopiedCards(run);

  if (typeChoicePending(run)) {
    if (modal.open) return;
    // The shop is hidden behind the window, so the relic's picture and effect stand above the Types (user, 2026-12-25).
    choiceDialog(
      "DNA Rewrite",
      `<div class="type-choice-relic">${relicArtwork(relicImage(content.artifactInfo.dna_rewrite.art))}<div><p>${esc(content.artifacts.dna_rewrite[2])}</p><b>Choose a monster Type for this run.</b></div></div>${iconChoiceGrid(iconChoices("race", content.cards), "race", (x) => `data-do="choose-monster-type" data-type="${x.name}" aria-label="${x.name}"`)}`,
      run,
    );
    await new Promise((resolve) =>
      modal.addEventListener("close", resolve, { once: true }),
    );
    return offerGoldenCards();
  }

  if (pendingRelicChoice(run)) {
    if (!modal.open) showRelicChoice(run);
    await new Promise((resolve) =>
      modal.addEventListener("close", resolve, { once: true }),
    );
    return offerGoldenCards();
  }

  // Set It Up, Lucky Loot (relics_dec9b, 2026-12-09) and Deck Master (relics_dec26): pick 1 card, like the Golden Card Sleeve.
  const cardChoice = pendingCardChoice(run, card);
  if (cardChoice && cardChoiceKey(cardChoice) !== refusedCardChoice) {
    if (modal.open) {
      await new Promise((resolve) =>
        modal.addEventListener("close", resolve, { once: true }),
      );
      return offerGoldenCards();
    }
    const key = CARD_CHOICE_RELICS[cardChoice.kind],
      info = content.artifactInfo[key],
      name = content.artifacts?.[key]?.[0] || key;
    const ask = CARD_CHOICE_ASKS[cardChoice.kind];
    // Discord Dec 20 (Colonelwheel; user: "yes do that"): a tap selects the card and shows its text, like Card Picker;
    // the button below makes the choice, so a misclick on a small picture no longer picks it.
    dialog(
      name,
      cardChoice.kind === REPRINT_KIND
        ? reprintChoiceMarkup(cardChoice.cards, { btn, cardButton, esc })
        : `<img style="height:140px" src="${relicImage(info.art)}"><p>${esc(ask)}</p><div class="cardgrid relic-card-choices">${cardChoice.cards.map((id) => cardButton(id, `data-do="relic-card-select" data-code="${id}"`).replace(/data-preview="[^"]*"/, "")).join("")}</div><div class="card-pick-text" aria-live="polite"></div><div class="pick-confirm">${btn("Choose a card", "relic-card", `data-kind="${cardChoice.kind}" disabled`, "primary")}</div>`,
    );
    modal.dataset.goldenRequired = "true";
    modal.querySelector("[data-do=close]")?.remove();
    await new Promise((resolve) =>
      modal.addEventListener("close", resolve, { once: true }),
    );
    return offerGoldenCards();
  }
  // Review Dec 21: no window when every deck card already has a sleeve (a Tag teammate's sleeve; golden_cards.pending).
  const chosen = run.golden_cards || [run.golden_card].filter(Boolean),
    free = [...new Set(run.selected.map((i) => run.pool[i]))].filter(
      (id) => id != null && !chosen.includes(id),
    ),
    pending = Math.min(
      run.artifacts.filter((x) => x === "golden_sleeve").length - chosen.length,
      free.length,
    );

  if (pending <= 0) return;

  if (modal.open) {
    await new Promise((resolve) =>
      modal.addEventListener("close", resolve, { once: true }),
    );
    return offerGoldenCards();
  }

  dialog(
    "Golden Card Sleeve",
    `<img class="golden-sleeve-reveal" style="height:140px" src="${relicImage(content.artifactInfo.golden_sleeve.art)}"><p>Choose a permanent golden card. ${pending} choice(s) remaining.</p><div class="cardgrid">${free.map((id) => cardButton(id, `data-do="golden-card" data-code="${id}"`).replace(/data-preview="[^"]*"/, "")).join("")}</div>`,
  );

  modal.dataset.goldenRequired = "true";
  modal.querySelector("[data-do=close]")?.remove();
  modal.classList.add("golden-choice-modal");

  const reveal = document.createElement("div");
  reveal.className = "golden-sleeve-stage";
  reveal.innerHTML = `<img src="${relicImage(content.artifactInfo.golden_sleeve.art)}" alt="Golden Card Sleeve">`;
  modal.append(reveal);
  setTimeout(() => reveal.remove(), 1680);

  await new Promise((resolve) =>
    modal.addEventListener("close", resolve, { once: true }),
  );
  return offerGoldenCards();
}

// Shiny cards: a duel card being inspected shines by its owner (previewLocation); anything else is the player's own.
function inspectOwner() {
  if (screen !== "duel" || !previewLocation) return 0;
  const [p, loc, seq] = previewLocation;
  const live = engine?.query?.(p, loc)?.[seq];
  return shinySide(live, p, loc, seq);
}
// Opens the card inspection window for a card id (poolIndex = the copy in the run's pool, for per-copy modifiers).
function inspect(id, poolIndex = null) {
  let cardInfo = card(id);
  if (!cardInfo) return;
  prioritizeLocalizedCard(Number(id));
  playUISound("inspect-open");
  if (screen === "duel" && previewLocation) {
    const [player, loc, seq] = previewLocation;
    const live = engine?.query(player, loc)?.[seq];
    if (
      live?.code === cardInfo.id &&
      (player === 0 || live.position & POS_FACEUP)
    )
      cardInfo = liveCardFacts(cardInfo, live, content.cards);
  }
  const mod = poolIndex === null ? null : state.run?.card_mods?.[poolIndex];
  const previous = modal.open
    ? {
        nodes: [...modal.childNodes],
        scroll: modal.scrollTop,
        focus: document.activeElement,
        parent: inspectParent,
      }
    : null;
  if (poolIndex !== null)
    cardInfo = modifiedCard(cardInfo, state.run, poolIndex);
  const deckStep = inspectDeck();
  dialog(
    cardInfo.name,
    `<div class="inspect${deckStep ? " has-deck-step" : ""}">${largeCardImage(id)}${shinyFoil(id, inspectOwner())}${deckStep ? `<span class="inspect-step inspect-deck-actions" data-inspect-deck="${id}" data-pool-index="${poolIndex ?? ""}"></span>` : ""}<div>${cardFacts(cardInfo)}<p class="copy-count"${deckStep ? " hidden" : ""}>${(inspectDeckRun()?.pool || []).filter((x) => x === Number(id)).length} owned · ${(inspectDeckRun()?.selected || []).filter((i) => inspectDeckRun().pool[i] === Number(id)).length} in deck</p>${liveCardDetails(Number(id))}${declaredCardLine()}${mod ? '<p class="badges">Faulty Printer: this copy has modified stats, Type, or Attribute.</p>' : ""}<h4>Effect / card text</h4><p class="inspect-effect" data-no-i18n>${cardTextHtml(displayCardText(cardInfo.desc), content, !!cardLinkSearchKey())}</p>${addedArchetypeLines(cardInfo)}${(screen === "draft" || tagUI?.view?.phase === "draft") && state.run?.artifacts.filter((x) => x === "golden_sleeve").length > (state.run.golden_cards || [state.run.golden_card].filter(Boolean)).length && !(state.run.golden_cards || [state.run.golden_card].filter(Boolean)).includes(Number(id)) && state.run.selected.some((i) => state.run.pool[i] === Number(id)) ? btn("Permanently designate golden card", "golden-card", `data-code="${id}"`) : ""}</div></div>`,
  );
  showHdPictures(modal);
  inspectParent = previous;
  fillInspectDeck();
  setupInspectTabs(id, !lesson);
}

let previewLocation = null;

// Card Details · Related Cards · Where to Find, in every card window but the tutorial's (Macke, Discord Dec 16: "Where to
// find" everywhere a card can be inspected; user, Dec 19: yes). The sources load only when that tab is opened.
// Inspection window extras (user's ideas, 2026-11-16): Add/Remove buttons while a deck editor is behind the window, and
// card-text links (card-links.js) while a deck editor or the Collection is. Solo uses the backend toggle, Tag its own.
function inspectDeck() {
  // The custom deck editor (Collection › My decks, Watch CPU duel): its own − / + (CawsMeCal, Discord Dec 27).
  const editor = CPUDeckEditor.open;
  if (editor && !editor.dead && editor.root.isConnected)
    return { editor, noMark: true };
  if (screen === "draft" && state.run && !fixedDeck(state.run, character()))
    return {
      run: state.run,
      toggle: async (i) => {
        try {
          await command("toggle", i);
          playUISound("deck-select");
        } finally {
          updateDraft();
        }
      },
    };
  // A pack opened in the shop (Matticus Finch 3rd, Discord Dec 19; user, Dec 19: "add the option to add or remove a card to
  // your deck to the pack opening inspect screen"): the same Add/Remove, when a solo run's packs are on screen.
  if (
    screen !== "draft" &&
    !tagUI &&
    state.run &&
    !fixedDeck(state.run, character()) &&
    document.querySelector("dialog.pack-theatre[open]")
  )
    return {
      run: state.run,
      noMark: true,
      toggle: async (i) => {
        await command("toggle", i);
        playUISound("deck-select");
      },
    };
  const view = tagUI?.view;
  if (
    screen === "tag" &&
    tagUI.tab === "deck" &&
    view?.run &&
    tagDeckEditable(view) &&
    !fixedDeck(view.run, content.characters[view.run.character])
  )
    return {
      run: view.run,
      toggle: (i) =>
        tagUI.action("card", {
          dataset: { index: String(i), id: String(view.run.pool[i]) },
        }),
    };
  // Draft Duels deck building (dev's note, 2026-11-28): Add/Remove in the window too. No card marks there.
  if (
    screen === "tag" &&
    tagUI instanceof DraftUI &&
    tagUI.mode === "editor" &&
    tagUI.duelist &&
    tagUI.room?.phase === "drafting"
  ) {
    const ui = tagUI;
    ui.picked ||= ui.pickedFromDeck();
    return {
      run: { ...ui.deckRun(), selected: ui.picked },
      noMark: true,
      toggle: (i) => ui.action("toggle", { dataset: { index: String(i) } }),
    };
  }
  return null;
}
// The run whose deck the inspection window edits: the Tag room's run on the Tag screen, else the solo run.
const inspectDeckRun = () =>
  screen === "tag" && tagUI?.view?.run ? tagUI.view.run : state.run;
// Fills the add/remove-from-deck buttons of the inspection window for the card on show.
function fillInspectDeck() {
  const box = modal.querySelector(".inspect-deck-actions");
  if (!box) return;
  const ctx = inspectDeck();
  if (!ctx) {
    box.remove();
    return;
  }
  const id = Number(box.dataset.inspectDeck);
  if (ctx.editor) {
    const step = ctx.editor.deckStep(id);
    if (!step) return box.remove();
    box.innerHTML = `<span class="inspect-step-row"><button type="button" data-inspect-deck-do="remove" aria-label="Remove from deck" title="Remove from deck" ${step.canRemove ? "" : "disabled"}>−</button><b aria-label="${step.named} in deck">${step.named}/3</b><button type="button" data-inspect-deck-do="add" aria-label="Add to deck" title="Add to deck" ${step.canAdd ? "" : "disabled"}>+</button></span>`;
    return;
  }
  const run = ctx.run,
    inDeck = new Set(run.selected),
    copies = run.pool.map((x, i) => (x === id ? i : -1)).filter((i) => i >= 0);
  const ins = copies.filter((i) => inDeck.has(i)).length,
    limit = cardLimit(run, card(id)),
    canAdd = copies.length > ins && !(limit != null && ins >= limit);
  // Under the card art (user, 2026-11-17): − in deck/owned +, like the Related Cards tab.
  // The card's mark (card-marks.js) below it (user, 2026-11-17); a tap cycles it like the tile's button.
  const [cls, sym, label] = MARKS[cardMark(run, id)],
    mark = ctx.noMark
      ? ""
      : `<button type="button" class="inspect-mark ${cls}" data-inspect-mark="${id}" aria-label="${label}" title="${label}"><i>${sym}</i></button>`;
  box.innerHTML = `<span class="inspect-step-row"><button type="button" data-inspect-deck-do="remove" aria-label="Remove from deck" title="Remove from deck" ${ins ? "" : "disabled"}>−</button><b aria-label="${ins} in deck, ${copies.length} owned">${ins}/${copies.length}</b><button type="button" data-inspect-deck-do="add" aria-label="Add to deck" title="Add to deck" ${canAdd ? "" : "disabled"}>+</button></span>${ctx.noMark ? "" : mark}`;
  const count = modal.querySelector(".copy-count");
  if (count) count.textContent = `${copies.length} owned · ${ins} in deck`;
}
// Which card-search state (draft or collection) a card-text link feeds when tapped (card-links.js).
const cardLinkSearchKey = () =>
  screen === "draft" && state.run
    ? "draft"
    : screen === "collection" && collectionKind === "cards"
      ? "collection"
      : screen === "tag" && tagUI?.tab === "deck" && tagUI.view?.run
        ? "tag-deck"
        : null;
// Click on a card mark button inside the inspection window: cycles the mark (solo deck editor or Tag room) and refreshes the buttons.
document.addEventListener("click", async (e) => {
  const markButton = e.target.closest("[data-inspect-mark]");
  if (markButton) {
    const el = { dataset: { cardMark: markButton.dataset.inspectMark } };
    markButton.disabled = true;
    try {
      if (screen === "draft") await cycleMark(el);
      else if (screen === "tag") await tagUI?.cycleMark(el);
    } finally {
      fillInspectDeck();
    }
    return;
  }
  const b = e.target.closest("[data-inspect-deck-do]");
  if (b) {
    const box = b.closest(".inspect-deck-actions"),
      ctx = inspectDeck();
    if (!box || !ctx || b.disabled) return;
    if (ctx.editor) {
      ctx.editor.change(
        Number(box.dataset.inspectDeck),
        b.dataset.inspectDeckDo === "add" ? 1 : -1,
      );
      fillInspectDeck();
      return;
    }
    const id = Number(box.dataset.inspectDeck),
      run = ctx.run,
      inDeck = new Set(run.selected),
      mods = run.card_mods || {},
      copies = run.pool
        .map((x, i) => (x === id ? i : -1))
        .filter((i) => i >= 0);
    const shown =
        box.dataset.poolIndex === "" ? null : Number(box.dataset.poolIndex),
      add = b.dataset.inspectDeckDo === "add";
    // The inspected copy first (it may be misprinted), then a plain copy, then any copy.
    const pool = copies.filter((i) => inDeck.has(i) !== add),
      plain = pool.filter((i) => mods[i] === undefined);
    const i = pool.includes(shown)
      ? shown
      : add
        ? (plain[0] ?? pool[0])
        : (plain.at(-1) ?? pool.at(-1));
    if (i == null) return;
    b.disabled = true;
    try {
      await ctx.toggle(i);
    } catch {
    } finally {
      fillInspectDeck();
    }
    return;
  }
  const a = e.target.closest("[data-card-link]");
  if (!a) return;
  e.preventDefault();
  const key = cardLinkSearchKey();
  if (!key) return;
  deckSearches[key] = linkSearch(a.dataset);
  inspectParent = null;
  closeDialog();
  if (key === "draft") {
    draftTab = "All";
    renderDraft();
  } else if (key === "collection") {
    renderCollection();
  } else {
    tagUI.deckFilter = "All";
    tagUI.render();
  }
});

// Builds the tabs of the inspection window (card, related cards, where to get it) and their lazy content.
function setupInspectTabs(id, withSources) {
  const details = modal.querySelector(".inspect");
  if (!details) return;
  const related = relatedCards(
      relatedIndex(collectionCards(), content.archetypes),
      id,
    ),
    relatedTotal = relatedCount(related);
  if (!withSources && !relatedTotal) return;

  const tabs = document.createElement("nav"),
    panels = [details];
  details.id = "collection-details-panel";
  // Adds a hidden tab panel after the last one and returns it.
  const panel = (cls, panelId) => {
    const section = document.createElement("section");
    section.className = cls;
    section.hidden = true;
    section.id = panelId;
    section.setAttribute("role", "tabpanel");
    panels.at(-1).after(section);
    panels.push(section);
    return section;
  };
  const relatedPanel = panel(
      "collection-card-sources related-cards-panel",
      "related-cards-panel",
    ),
    sources = withSources
      ? panel("collection-card-sources", "collection-sources-panel")
      : null;

  tabs.className = "inspection-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Card inspection");

  tabs.innerHTML = `<button role="tab" aria-selected="true" aria-controls="collection-details-panel">Card Details</button><button role="tab" aria-selected="false" aria-controls="related-cards-panel">Related Cards<span class="related-tab-count" ${relatedTotal ? "" : "hidden"}>${relatedTotal}</span></button>${sources ? '<button role="tab" aria-selected="false" aria-controls="collection-sources-panel">Where to Find</button>' : ""}`;

  details.setAttribute("role", "tabpanel");
  details.before(tabs);

  let loading = false;

  const buttons = [...tabs.children];

  // Shows tab `index`, hides the others; card sources load on the first visit, related cards mount when shown.
  const select = (index) => {
    panels.forEach((panel, i) => (panel.hidden = i !== index));
    buttons.forEach((button, i) => {
      button.setAttribute("aria-selected", String(i === index));
      button.tabIndex = i === index ? 0 : -1;
    });
    modal.scrollTop = 0;

    if (panels[index] === sources && !loading) {
      loading = true;
      void showCollectionSources(id, sources);
    }
    if (panels[index] === relatedPanel)
      mountRelated(relatedPanel, id, {
        cards: collectionCards(),
        archetypes: content.archetypes,
        card,
        image,
        inspect,
        deck: relatedDeck,
        error: (e) => toast(e.message),
      });
  };

  mountRelatedStrip(details.lastElementChild, related, {
    card,
    image,
    inspect,
    showAll: () => {
      select(panels.indexOf(relatedPanel));
      buttons[panels.indexOf(relatedPanel)].focus();
    },
  });

  const last = buttons.length - 1;
  buttons.forEach((button, i) => {
    button.tabIndex = i === 0 ? 0 : -1;
    button.addEventListener("click", () => select(i));
    button.addEventListener("keydown", (event) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : (i + (event.key === "ArrowRight" ? 1 : last)) % buttons.length;
        select(next);
        buttons[next].focus();
      }
    });
  });
}

// The deck the Related Cards tab edits: solo and Tag deck editors can add and remove copies; elsewhere it only counts.
function relatedDeck() {
  if (screen === "draft" && state.run)
    return {
      run: state.run,
      editable: !fixedDeck(state.run, character()),
      toggle: async (i) => {
        try {
          await command("toggle", i);
          playUISound("deck-select");
        } finally {
          updateDraft();
        }
      },
    };
  if (screen === "tag") {
    const view = tagUI?.view;
    if (!view?.run) return null;
    return {
      run: view.run,
      editable:
        tagUI.tab === "deck" &&
        tagDeckEditable(view) &&
        !fixedDeck(view.run, content.characters[view.run.character]),
      toggle: (i) => tagUI.action("card", { dataset: { index: String(i) } }),
    };
  }
  return state.run && screen !== "collection"
    ? { run: state.run, editable: false }
    : null;
}

// Fills `target` with the packs and shops that can give the card (Collection screen).
async function showCollectionSources(id, target) {
  target.textContent = "Loading card sources…";

  try {
    const sources = await command("card-sources", Number(id));
    if (!target.isConnected) return;

    loadActiveFavourites();
    target.innerHTML = `<h4>Booster Packs</h4><div class="source-packs">${sources.packs.map((pack) => `<span class="source-pack"><img loading="lazy" src="assets/packs/${esc(pack.id)}.jpg" alt="${esc(pack.name)}" title="${esc(pack.name)}">${packStar(pack.id, pack.name)}</span>`).join("") || "<p>None in the current campaign.</p>"}</div><h4>Opponent Decks</h4><div class="source-opponents">${sources.opponents.map((opponent) => `<figure><img loading="lazy" src="assets/${esc(opponent.sprite)}" alt="${esc(opponent.name)}"><figcaption>${esc(opponent.name)}<small>${esc(opponent.label)}</small></figcaption></figure>`).join("") || "<p>None in the current campaign.</p>"}</div>`;
  } catch {
    if (target.isConnected)
      target.textContent = "Card sources could not be loaded.";
  }
}

// Card lookup (user, Dec 19, card-lookup.js): every card and the packs holding it, from the solo run screens. Not in
// fixed-deck runs (Copycat, Dueling Engine): their shop sells relics only.
const LOOKUP_SCREENS = new Set(["shop", "draft", "routes"]);
function lookupOnScreen() {
  return (
    !!state?.run &&
    LOOKUP_SCREENS.has(screen) &&
    !fixedDeck(state.run, character())
  );
}
function showCardLookup() {
  if (!state?.run || !content) return false;
  playUISound("inspect-open");
  openCardLookup({
    cards: collectionCards,
    card,
    image,
    packs: () => content.packs,
    packName: (id) => packInfo(id)?.name || id,
    run: () => state.run,
    inShop: () => screen === "shop",
    inspect: (id) => {
      const under = modal.open;
      inspect(id);
      /* a window left open before the lookup sat under it */ if (under)
        raiseModal();
    },
  });
  return true;
}
// Remembers the card shown in the duel preview panel and where it sits on the board.
function setPreview(id, element = null) {
  if (!id) return;
  preview = Number(id);
  previewLocation = element?.dataset.zone
    ? element.dataset.zone.split(",").map(Number)
    : element?.dataset.hand !== undefined
      ? [0, L.HAND, Number(element.dataset.hand)]
      : element?.dataset.location
        ? element.dataset.location.split(",").map(Number)
        : element?.dataset.target !== undefined
          ? promptCardLocation(Number(element.dataset.target))
          : pileLocation(element);
  const box = document.querySelector(".inspection");
  if (box) {
    const location = previewLocation?.join(",") || "",
      previous = previewRenders.get(box);
    if (
      previous?.id === preview &&
      previous.location === location &&
      previous.snapshot === snapshot
    )
      return;
    const markup = previewMarkup();
    if (box.innerHTML !== markup) box.innerHTML = markup;
    showHdPictures(box);
    previewRenders.set(box, { id: preview, location, snapshot });
  }
}

// Graveyard and banished piles show their top card; inspect it live so relics like Surgery show.
// A card in a "choose a card" prompt is found through the prompt, so its preview shows live and boosted stats like the
// hand does (Discord, Nov 15: searching the Deck showed printed stats).
function promptCardLocation(i) {
  const entry = selectionEntries()[i]?.c;
  return entry && entry.location !== undefined
    ? [entry.controller ?? 0, entry.location, entry.sequence]
    : null;
}
// Maps a pile element (data-pile="player,grave|banished") to an EDOPro location; null when not a pile.
function pileLocation(element) {
  const [player, kind] = (element?.dataset.pile || "").split(","),
    loc = { grave: L.GRAVE, banished: L.REMOVED }[kind];
  if (!snapshot || loc === undefined) return null;
  const items = snapshot.players[+player]?.[kind] || [];
  const seq = items.findLastIndex(Boolean);
  return seq < 0 ? null : [+player, loc, seq];
}

// The card name a face-up card on the field declared (Prohibition; duel.js declaredCards), for the panel and the card window.
function declaredCardLine() {
  if (screen !== "duel" || !previewLocation) return "";
  const [player, loc, seq] = previewLocation,
    live =
      loc === L.SZONE
        ? snapshot?.players[player]?.spells[seq]
        : loc === L.MZONE
          ? snapshot?.players[player]?.monsters[seq]
          : null,
    declared = live?.position & POS_FACEUP ? card(live.declaredCard) : null;
  return declared
    ? `<p class="declared-card"><span>Declared card:</span> <b>${esc(declared.name)}</b></p>`
    : "";
}

// What the window of revealed cards (revealed-cards.js) draws a card with.
const revealedCardsUi = {
  image,
  name: (code) => esc(card(code)?.name || "Card"),
  details: (code) => (card(code) ? cardFactsMarkup(card(code)) : ""),
};
// Markup of the card preview panel: card text plus live board facts (current ATK/DEF, counters, effects).
function previewMarkup() {
  let cardInfo = card(preview);

  if (cardInfo && snapshot && screen === "duel" && previewLocation) {
    const [player, loc, seq] = previewLocation;
    const zone =
      {
        [L.HAND]: "hand",
        [L.MZONE]: "monsters",
        [L.GRAVE]: "grave",
        [L.REMOVED]: "banished",
      }[loc] || "spells";
    const live =
      loc === L.EXTRA || loc === L.DECK
        ? (() => {
            const x = engine?.query?.(player, loc) || [];
            return x.find((e) => e?.sequence === seq) || x[seq];
          })()
        : snapshot.players[player]?.[zone]?.[seq];
    if (live?.code === cardInfo.id && (player === 0 || live.position & 5)) {
      cardInfo = liveCardFacts(cardInfo, live, content.cards);
      if (player === 0 && [L.HAND, L.GRAVE, L.EXTRA, L.DECK].includes(loc))
        cardInfo.summoned = summonedStats(live, seq);
      // Your own Set monster: relic and Field Spell bonuses only reach it face-up, so show what it will have once flipped
      // (Discord, 2026-11-16: the bonus chips showed under printed stats).
      if (player === 0 && loc === L.MZONE && !(live.position & 5)) {
        cardInfo.summoned = summonedStats(live, seq);
        if (cardInfo.summoned) {
          cardInfo.summoned.faceUp = true;
          /* itch 2026-12-07 (Squirrel_cassadea): a Set monster shows the Attribute an Attribute relic gives it face-up, like its Face-up stats. */ if (
            cardInfo.summoned.attribute
          )
            cardInfo = { ...cardInfo, attribute: cardInfo.summoned.attribute };
        }
      }
      cardInfo.activeEffects = activeEffects(live, player, loc);
    }
  }

  if (!cardInfo)
    return "<p>Tap a card to inspect it. Tap it again or choose an action to play.</p>";
  return `${largeCardImage(cardInfo.id)}${shinyFoil(cardInfo.id, inspectOwner())}${cardFactsMarkup(cardInfo, declaredCardLine())}`;
}
// A card's name, type line, Level, ATK/DEF and text, for the preview beside the field and the revealed cards.
// note: one more line above the text.
function cardFactsMarkup(cardInfo, note = "") {
  return `<h3>${esc(cardInfo.name)}</h3><div class="badges">${cardBadges(cardInfo)}</div>${cardInfo.data.type & TYPE_MONSTER ? `<div class="stats"><img class="genre-icon" src="assets/icons/level-star.png" alt="Level"> ${cardInfo.level}<br>ATK ${cardInfo.atk < 0 ? "?" : statText(cardInfo.atk)} / DEF ${cardInfo.defense < 0 ? "?" : statText(cardInfo.defense)}${cardInfo.summoned && (cardInfo.summoned.atk !== cardInfo.atk || cardInfo.summoned.defense !== cardInfo.defense) ? `<br><span class="summoned-stats">${cardInfo.summoned.faceUp ? `Face-up: ATK ${statText(cardInfo.summoned.atk)} / DEF ${statText(cardInfo.summoned.defense)}` : `On the field: ATK ${statText(cardInfo.summoned.atk)} / DEF ${statText(cardInfo.summoned.defense)}`}</span>` : ""}${cardInfo.activeEffects || ""}</div>` : ""}${genreIcons(cardInfo)}${note}<div class="card-text">${esc(displayCardText(cardInfo.desc))}</div>${addedArchetypeLines(cardInfo)}`;
}

// Relic and Field Spell bonuses apply only on the field, so a monster in hand also shows the stats it would be summoned with.
function activeEffects(live, player, loc) {
  if (
    typeof engine?.query !== "function" ||
    !live?.code ||
    !(card(live.code)?.data?.type & TYPE_MONSTER) ||
    ![L.MZONE, L.HAND].includes(loc) ||
    (loc === L.HAND && player !== 0)
  )
    return "";
  try {
    const smart = smartContext(engine, player, L),
      target = { ...live, controller: player, location: loc },
      negated = player === 0 && relicNegated(),
      computed = negated
        ? { relics: [], curses: [] }
        : smart.statSources(target, player),
      base = card(live.code);
    // Mod relics' and curses' Lua stat effects on a field monster, as the core applies them (engine.js relicStats; a modder's
    // request, 2026-12-14: a Lua relic's +400 ATK showed no icon). Asked only here, when the window is drawn.
    const fromLua =
        loc === L.MZONE && typeof engine.relicStats === "function"
          ? engine.relicStats(player, live.sequence)
          : [],
      cursed = (x) => x.key.startsWith("curse:");
    // Every relic's Lua is tagged since Dec 22 (passives.script), so the core's row for a relic is its whole amount on this
    // monster and replaces the table's (smart_policy.statSources): game relics the table leaves out are credited too.
    const relics = mergeStatSources(
        computed.relics,
        negated ? [] : fromLua.filter((x) => !cursed(x)),
        { replace: true },
      ),
      curses = mergeStatSources(
        computed.curses,
        fromLua.filter(cursed).map((x) => ({ ...x, key: x.key.slice(6) })),
      );
    const rows = [
      ...relics
        .filter((x) => content.artifactInfo[x.key])
        .map((x) => ({
          kind: "relic",
          src: relicImage(content.artifactInfo[x.key].art),
          name: content.artifacts[x.key]?.[0] || "",
          atk: x.atk,
          def: x.def,
          setAtk: x.setAtk,
          setDef: x.setDef,
          lvl: x.lvl,
          setLvl: x.setLvl,
        })),
      ...curses
        .filter((x) => x.atk || x.def || x.setAtk != null || x.setDef != null)
        .map((x) => ({
          kind: "curse",
          src: curseIconFile(x.key),
          name: content.curses?.[x.key]?.[0] || "",
          atk: x.atk,
          def: x.def,
          setAtk: x.setAtk,
          setDef: x.setDef,
        })),
    ];
    if (loc === L.MZONE) {
      // A face-up card equipped to this monster.
      const here = (x, side) =>
        x?.position & POS_FACEUP &&
        x.equipCard?.controller === player &&
        x.equipCard?.sequence === live.sequence &&
        x.equipCard?.location === L.MZONE;
      const backs = [0, 1].flatMap((side) =>
          engine.query(side, L.SZONE).filter(Boolean),
        ),
        equips = backs.filter(here);
      for (const x of equips)
        rows.push({
          kind: "card",
          src: image(x.code),
          name: card(x.code)?.name || "",
        });
      // The ATK or DEF change the rows so far account for; a remainder sends the search on to other face-up cards.
      const explained = (key) =>
          rows.reduce((sum, x) => sum + (x[key] || 0), 0),
        unexplained =
          !equips.length &&
          base.atk >= 0 &&
          base.defense >= 0 &&
          ((!rows.some((x) => x.setAtk != null) &&
            live.attack - base.atk !== explained("atk")) ||
            (!rows.some((x) => x.setDef != null) &&
              live.defense - base.defense !== explained("def")));
      if (unexplained) {
        const others = [
          ...backs.filter((x) => x.position & POS_FACEUP),
          ...[0, 1].flatMap((side) =>
            engine
              .query(side, L.MZONE)
              .filter(
                (x) =>
                  x &&
                  x.position & POS_FACEUP &&
                  !(side === player && x.sequence === live.sequence),
              ),
          ),
        ];
        const seen = new Set();
        for (const x of others) {
          const faceUp = card(x.code);
          if (faceUp && !seen.has(x.code) && changesStats(faceUp.desc, base)) {
            seen.add(x.code);
            rows.push({ kind: "card", src: image(x.code), name: faceUp.name });
          }
        }
      }
    }
    return activeEffectsMarkup(rows, esc);
  } catch {
    return "";
  }
}

// Tag's stand-in engine gets the team's relic and curse numbers from TagDuel.statModifiers; PvP gets none, so no forecast.
// Relics' and curses' Lua field effects are asked from the core (engine.js relicForecast); the relics smart_policy's table
// counts (relicTableKinds) keep its numbers, every other relic (mods' and game relics it leaves out) is the core's.
function summonedStats(live, seq) {
  if ((tagUI && !engine?.aiModifiers) || typeof engine?.query !== "function")
    return null;
  try {
    const smart = smartContext(engine, 0, L),
      target = { ...live, controller: 0, location: L.HAND, sequence: seq };
    const lua =
        typeof engine.relicForecast === "function" && live.location != null
          ? engine
              .relicForecast(0, live.location, live.sequence ?? seq)
              .filter(
                (x) =>
                  x.key.startsWith("curse:") ||
                  (!relicNegated() &&
                    !relicTableKinds().has(
                      content.artifactInfo[x.key]?.effect,
                    )),
              )
          : [],
      last = (f) => lua.reduce((y, x) => x[f] ?? y, null),
      plus = (v, k, printed) => {
        if (v < 0) return v;
        const K = k === "atk" ? "Atk" : "Def",
          fin = last("final" + K),
          set = last("set" + K);
        /* a final value is the stat; a set value replaces the printed one and boosts still add */ return fin !=
          null
          ? Math.max(0, fin)
          : Math.max(
              0,
              (set != null ? set + v - Math.max(0, printed ?? 0) : v) +
                lua.reduce((n, x) => n + (x[k] || 0), 0),
            );
      };
    return {
      atk: plus(
        smart.projectedAttack(target, { equips: false }),
        "atk",
        card(live.code)?.atk,
      ),
      defense: plus(
        smart.projectedDefense(target, { equips: false }),
        "def",
        card(live.code)?.defense,
      ),
      attribute: smart.projectedAttributes?.(target)?.join(" / "),
    };
  } catch {
    return null;
  }
}

let titleMotion = null;

// Draws the current `screen` into #app. Every screen change and most state changes end here; it first tears down
// anything the previous screen left running (tour, shopkeeper animation, duel DOM), then calls the screen's render function.
function render() {
  if (screen !== "shop") closeShopTour();
  if (screen !== "routes") closeRoutesTour();
  routeRelicHover?.hide();
  if (screen !== "shop" && (shopkeeperSmall || shopkeeperShrinking)) {
    cancelShopkeeperShrink();
    shopkeeperSmall = false;
    resetShopkeeperRightClicks();
  }
  syncBackgroundAnimations();
  if (screen !== "duel") {
    clearDuelDOM(app);
    resetHandDrag();
  }
  if (screen !== "ending") clearShadowVictory();
  titleMotion?.destroy();
  titleMotion = null;
  if (screen === "tag") {
    tagUI?.render();
    return;
  }
  removeActions();
  if (screen !== "duel") clearTimeout(aiTimer);
  ({
    title: renderTitle,
    characters: renderCharacters,
    draft: renderDraft,
    routes: renderRoutes,
    shop: renderShop,
    achievements: renderAchievements,
    relics: renderRelics,
    settings: renderSettings,
    cosmetics: renderCosmetics,
    tutorial: renderTutorial,
    collection: renderCollection,
    stats: renderStats,
    gallery: renderGallery,
    ending: renderEnding,
    duel: renderDuel,
    "mod-page": renderModPage,
  })[screen]();
  track(screenMusic());
  observeModEvents(screen, state);
}

// Switches to another screen by name and redraws; handles the leaving cleanup (gallery) and redirects while a reward is pending.
function go(name) {
  if (collectionDeckEditor) closeCollectionDeckEditor();
  if (name === "title" && SB_MODE) {
    void openDuelBets();
    return;
  }
  if (name !== "gallery" && screen === "gallery") leaveGallery();
  if (name === "routes" && state.run?.reward_slots?.pending) {
    if (rewardDeckReturn) go(state.run.stage === "shop" ? "shop" : "ending");
    return;
  }
  if (rewardDeckReturn && !["draft", "shop", "ending"].includes(name))
    rewardDeckReturn = false;
  if (name !== "duel") {
    clearTimeout(heldChainTimer);
    heldChainTimer = 0;
    heldChainPointer = null;
    heldAlwaysChain = false;
    heldChainPrompt = null;
  }
  cancelCharacterEntrance();
  if (name !== "ending") clearShadowVictory();
  clearDuelEmotes();
  flushDraftTap();
  if (name !== "shop") keeperTalk.hush();
  if (name !== "shop" || screen !== "shop") {
    cancelShopkeeperShrink();
    shopkeeperSmall = false;
    resetShopkeeperRightClicks();
  }
  const pendingRewards =
    ["shop", "ending"].includes(name) && state.run?.reward_slots?.pending;
  if (pendingRewards) rewardMusic = true;
  if (name !== screen) previousScreen = screen;
  screen = name;
  syncBackgroundAnimations();
  render();
  if (name === "shop") settleViewport();
  if (
    ["draft", "shop"].includes(name) &&
    ((state.run?.artifacts.includes("dna_rewrite") &&
      !state.run.monster_type) ||
      state.run?.copied_cards?.length ||
      pendingRelicChoice(state.run) ||
      pendingCardChoice(state.run, card)) &&
    !modal.open
  )
    void offerGoldenCards();
  if (pendingRewards) {
    if (rewardDeckReturn) {
      rewardDeckReturn = false;
      if (modal.querySelector(".reward-screen")) {
        modal.showModal();
        rewardPresentation?.refresh();
      } else showRewardSlots();
    } else showVictoryReceipt();
  }
}

let menu = baseMenu,
  menuPage = "main",
  menuPageEntry = null;

// Start the title carousel on the saved-run action, regardless of menu order.

menuIndex = baseMenu.findIndex((item) => item[4] === "continue");

// Close button (CITYDRIVER, user 2026-11-16): top right of the main menu beside the language flag, in every build. The
// Windows app and Android close; a browser tab closes only if the browser allows it, otherwise the player is told how.
let closingGame = false;
// Quit button: asks the Windows app or the Android app to quit; in a browser it saves (cloud first if on) and shows a closing message.
function closeGame() {
  if (window.ShadowDesktop?.quit) {
    window.ShadowDesktop.quit();
    return;
  }
  if (typeof window.ShadowNative?.quit === "function") {
    window.ShadowNative.quit();
    return;
  }
  // Discord 2026-12-08 (Stylish Alastor, iOS Safari on itch.io): "Your progress is saved" was only true on the device, and
  // iOS later deleted itch.io's local data, so his cloud save was 3 duels behind. With cloud save on, the save goes up first
  // (device-backup.js uploadNow, which waits out the server's 20-second gap), and the message says if it did not.
  if (deviceBackup.isEnabled() && uploadAllowed("backup")) {
    if (closingGame) return;
    closingGame = true;
    toast("Saving your progress to the cloud…");
    void persist()
      .catch(() => {})
      .then(() => deviceBackup.uploadNow())
      .catch((error) => ({ enabled: true, ok: false, error: error?.message }))
      .then((sent) => {
        closingGame = false;
        if (sent?.enabled && !sent.ok) {
          toast(
            "Your progress is saved on this device, but cloud save could not upload it yet. Stay online and press ✕ again before you close this tab.",
            { replace: true },
          );
          return;
        }
        try {
          window.close();
        } catch {}
        setTimeout(() => {
          if (!window.closed)
            toast("Your progress is saved. Close this tab or window to quit.", {
              replace: true,
            });
        }, 300);
      });
    return;
  }
  try {
    window.close();
  } catch {}
  setTimeout(() => {
    if (!window.closed)
      toast("Your progress is saved. Close this tab or window to quit.");
  }, 300);
}
// Draws the main menu carousel (menu cards, footer, version label, notices).
function renderTitle() {
  resetPageZoom();
  void remindReplayUpload(() => screen === "title");
  queueMicrotask(askDualScreens);
  titleMotion?.destroy();
  const activeMenu = menuPageEntry || menu[menuIndex]?.[4];
  menuPageEntry = null;
  const hasSave = (state.slots || []).some((slot) => slot.run);
  menu =
    menuPage === "online"
      ? [...onlineMenu]
      : baseMenu.filter(
          (item) =>
            !["tutorial", "achievements"].includes(item[4]) &&
            (item[4] !== "duel-bets" ||
              state.profile.shadow_betting_unlocked) &&
            (item[4] !== "sandbox" || sandboxUnlocked()) &&
            (item[4] !== "continue" || hasSave),
        );
  if (menuPage === "main" && state.profile.gallery_unlocked)
    menu.push(["Gallery", 75500286, "spell", "Under construction", "gallery"]);
  menuIndex = menu.findIndex((item) => item[4] === activeMenu);
  if (menuIndex < 0)
    menuIndex = Math.max(
      0,
      menu.findIndex((item) => item[4] === "characters"),
    );
  app.innerHTML = `<div class="title"><a class="discord-link" href="https://discord.gg/QD36Q3VG7F" target="_blank" rel="noopener noreferrer" aria-label="Join YGO Rogue Duelist on Discord" title="Discord"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.3 4.4a19.8 19.8 0 0 0-4.9-1.5l-.6 1.2a18.3 18.3 0 0 0-5.6 0l-.6-1.2a20 20 0 0 0-4.9 1.5C.6 9 .1 13.5.4 18a20 20 0 0 0 6 3l1.2-2a12 12 0 0 1-1.9-.9l.5-.4c3.8 1.8 7.9 1.8 11.6 0l.5.4-1.9.9 1.2 2a20 20 0 0 0 6-3c.4-5.2-.7-9.6-3.3-13.6ZM8.3 15.4c-1.1 0-2-1-2-2.3s.9-2.3 2-2.3 2 1 2 2.3-.9 2.3-2 2.3Zm7.4 0c-1.1 0-2-1-2-2.3s.9-2.3 2-2.3 2 1 2 2.3-.9 2.3-2 2.3Z"/></svg></a>${modsReleased() ? `<button class="mods-button" data-do="mods" aria-label="Mods" title="Mods"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/></svg>${modsActive() ? `<b class="mods-count">${modsInfo().mods.length}</b>` : ""}</button>` : ""}${Array.from({ length: 24 }, (_, i) => `<i class="particle" style="left:${i * 4.2}%;animation-delay:-${i * 0.47}s;animation-duration:${6 + (i % 5)}s"></i>`).join("")}<button class="patch-notes-button" data-do="patch-notes" aria-label="Patch notes" title="Patch notes"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.6 2H4.4Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg></button><button class="language-button" data-do="language" aria-label="Language" title="Language">${flagSvg(currentLanguage())}</button><button class="close-game-button" data-do="close-game" aria-label="Close the game" title="Close the game">×</button><img class="game-logo" src="assets/rogue-duelist-logo.png" alt="Yu-Gi-Oh: Rogue Duelist"><div class="carousel">${menu
    .map((item, i) => {
      let offset = (i - menuIndex + menu.length) % menu.length;
      if (offset > 3) offset -= menu.length;
      return `<button class="menu-card menu-frame ${esc(item[2])}" data-menu="${i}" data-distance="${Math.abs(offset)}" style="--menu-offset:${offset};left:${50 + offset * 23}%;scale:${offset ? ".72" : "1"};z-index:${10 - Math.abs(offset)};filter:${offset ? "brightness(.58)" : "none"};animation-delay:-${i * 0.8}s" ${Math.abs(offset) > 2 ? "hidden" : ""}><span class="menu-frame-skin" aria-hidden="true"></span><div class="art"><img src="${item[4] === "gallery" ? "assets/Meerkat.png" : "assets/menu/" + item[1] + ".jpg" + (item[4] === "online" ? "?v=unity-610" : "")}" alt=""></div><h3>${esc(tr(item[0]))}</h3></button>`;
    })
    .join(
      "",
    )}</div><div class="title-meta"><small class="title-version">v${esc(replayVersion)}</small>${titleCompletion()}</div>${cloudSaveNotice()}${launcherNotice()}<small style="padding-bottom:8px">Fan Experiment · EDOPro core · Progress saved on this device</small></div>`;
  titleMotion = mountMenuMotion(
    app.querySelector(".carousel"),
    menu.length,
    menuIndex,
    (index) => {
      menuIndex = index;
    },
  );
  fitMenuTitles();
  initSurvey150k(dialog, content, { unmodded: resultsAllowed });
  initResults150k(dialog, content, {
    soundVolume: () => (state.settings.sound || 0) / 100,
  });
  void maybeShowNewPatchNotes(dialog, () => screen === "title" && !modal.open);
}
// Menu card names stay on one line in every language: a name too long for its box gets a smaller font instead
// (user, 2026-11-09). Runs after the translation pass and again once the card font has loaded or the window resizes.
function fitMenuTitles() {
  requestAnimationFrame(() => {
    // Cards far from the centre are [hidden] (display:none) and measure 0, so they were never fitted and stayed
    // clipped once the carousel brought them in (Kzulu, 2026-11-10: "WATCH CPU DU"). Un-hide them for the
    // measurement and hide them again in the same task, so nothing is painted. Reads and writes are batched:
    // one layout per pass instead of one per title.
    const heads = [...app.querySelectorAll(".title .menu-card h3")];
    if (!heads.length) return;
    const hiddenCards = heads
      .map((heading) => heading.closest(".menu-card"))
      .filter((menuCard) => menuCard.hidden);
    for (const menuCard of hiddenCards) menuCard.hidden = false;
    for (const heading of heads) heading.style.fontSize = "";
    let todo = heads;
    for (let pass = 0; pass < 3 && todo.length; pass++) {
      const next = todo
        .map((heading) => {
          if (
            heading.scrollWidth <= heading.clientWidth + 1 ||
            !heading.clientWidth
          )
            return null;
          const style = getComputedStyle(heading),
            pad =
              parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
            size = parseFloat(style.fontSize);
          return [
            heading,
            Math.max(
              6,
              Math.floor(
                ((size * (heading.clientWidth - pad)) /
                  (heading.scrollWidth - pad)) *
                  10,
              ) / 10,
            ),
          ];
        })
        .filter(Boolean);
      for (const [heading, size] of next) heading.style.fontSize = size + "px";
      todo = next.filter(([, size]) => size > 6).map(([heading]) => heading);
    }
    for (const menuCard of hiddenCards) menuCard.hidden = true;
  });
}
document.fonts?.ready.then(() => {
  if (screen === "title") fitMenuTitles();
});
// The card font loads on first use, after the first fit measured the fallback font.
document.fonts?.addEventListener?.("loadingdone", () => {
  if (screen === "title") fitMenuTitles();
});
addEventListener(
  "resize",
  () => {
    if (screen === "title") fitMenuTitles();
  },
  { passive: true },
);

let copycatTaps = 0,
  deviceSecretTaps = 0,
  secretPlaying = false;

// Gallery (user, 2026-11-25): an Audio tab with the soundtrack and every voice line, and an Images tab with every sleeve,
// shown zoomed in a little. It only points at files the game already ships: content.soundtrack and content.summonVoices
// come from tools/build_android.py, the rest from the lists the duels use. A track plays on the menu music player
// (screenMusic returns it while the Gallery is open) with a player bar under the lists (gallery-player.js); voice lines
// play one at a time at the Voice volume.
// Sub tabs (user, 2026-11-30): Audio splits into Soundtrack and Voice Lines, Images into Portraits, Sleeves and Backgrounds.
// Like the sleeves and voice lines, the Gallery shows every portrait and background whether or not it is unlocked yet.
let galleryTab = "audio",
  galleryTrack = null,
  galleryVoice = null,
  galleryVoicePath = "",
  galleryViewItems = [];
const gallerySub = { audio: "soundtrack", images: "portraits" };
const MUSIC_OFF_NOTE = "Music is at 0% in Settings.";
const GALLERY_SUBTABS = {
  audio: [
    ["soundtrack", "Soundtrack"],
    ["voices", "Voice Lines"],
  ],
  images: [
    ["portraits", "Portraits"],
    ["sleeves", "Sleeves"],
    ["backgrounds", "Backgrounds"],
  ],
};
// Every playable character, then every opponent with a portrait of its own, by tier. Ultimate Collector decks and repeated
// forms (Mokuba, Duke, PaniK...) reuse a portrait already listed, so each picture shows once. Pure: tests run it on content.json.
function galleryPortraitGroups(data) {
  const playable = data.playable || [],
    collectors = new Set(data.ultimateCollectors || []),
    seen = new Set();
  // The Gallery entry of character i, or null when it has no portrait or its picture is already listed.
  const take = (i) => {
    const x = data.characters[i];
    if (!x?.sprite || seen.has(x.sprite)) return null;
    seen.add(x.sprite);
    return { src: "assets/" + x.sprite, name: x.name, tier: x.tier || 0 };
  };
  const characters = playable.map(take).filter(Boolean);
  const opponents = data.characters
    .map((x, i) => (playable.includes(i) || collectors.has(i) ? null : take(i)))
    .filter(Boolean)
    .sort(
      (a, b) => (a.tier || 9) - (b.tier || 9) || a.name.localeCompare(b.name),
    );
  const tiers = [...new Set(opponents.map((opponent) => opponent.tier))].map(
    (tier) => [
      tier ? "Tier " + tier : "Other",
      opponents.filter((opponent) => opponent.tier === tier),
    ],
  );
  return {
    characters,
    tiers,
    others: [
      { src: "assets/shopkeeper.png", name: "Shopkeeper" },
      { src: "assets/time-wizard.png", name: "Time Wizard" },
    ],
  };
}
// Duel backdrops (their still frames) and each playable character's select-screen background, with its alternate loadout's.
const GALLERY_SCENE_NAMES = {
  duel: "Spiral",
  "duel-summoning": "Summoning Circle",
  "duel-glyphs": "Glyphs",
  "duel-embers": "Embers",
  "duel-stars": "Starfield",
  "duel-aurora": "Aurora",
  "duel-ripples": "Ripples",
  "duel-rays": "Light Rays",
};
// Gallery: groups duel and menu background scenes (stills or clips) for the Images tab.
function galleryBackgroundGroups(data, scenes) {
  const duel = scenes.map((scene) => ({
    src:
      scene === "duel"
        ? "assets/duel-spiral-still.png"
        : `assets/backgrounds/${scene}.jpg`,
    name: GALLERY_SCENE_NAMES[scene] || scene,
    scene: scene,
  }));
  const characters = (data.playable || []).flatMap((i) => {
    const x = data.characters[i];
    if (!x) return [];
    const a = x.alternate;
    return [
      {
        src: "assets/" + (x.background || `character-backgrounds/${i}.jpg`),
        name: x.name,
      },
      ...(a?.background
        ? [{ src: "assets/" + a.background, name: `${x.name} · ${a.name}` }]
        : []),
    ];
  });
  return { duel, characters };
}
// Gallery: the voice lines for the Audio tab: boss voices, monster summon voices and finisher words.
function galleryVoices() {
  const boss = (content.bossVoices || [])
    .map((file) => {
      const i = /^boss-(\d+)\./.exec(file)?.[1];
      return {
        path: "assets/sfx/boss/" + file,
        label:
          i != null
            ? content.characters[+i]?.name || file
            : "Ultimate Collector",
        order: i != null ? +i : 1e9,
      };
    })
    .sort((a, b) => a.order - b.order);
  const summons = (content.summonVoices || [])
    .map((code) => ({
      path: `assets/sfx/summon-${code}.mp3`,
      label: cardsById.get(code)?.name || String(code),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const finishers = ["PERFECT", ...juice.KILL_WORDS].map((word) => ({
    path: `assets/sfx/kill-${word.toLowerCase()}.wav`,
    label: word,
  }));
  const defeat = [
    "assets/sfx/you-lose.wav",
    ...(content.loseVoices || []).map((file) => "assets/sfx/lose/" + file),
  ].map((path, i) => ({ path, label: "#" + (i + 1) }));
  return [
    ["Boss duels", boss],
    ["Legendary summons", summons],
    ["Finishers", finishers],
    ["Defeat taunts", defeat],
    [
      "Shopkeeper",
      [{ path: "assets/sfx/shopkeeper-laugh.mp3", label: "Shopkeeper" }],
    ],
  ];
}
// Gallery: the Audio tab (music tracks or voice lines, with a note when the volume is 0).
function galleryAudioPane() {
  const voice = gallerySub.audio === "voices",
    off = voice
      ? !state.settings.voice && "Voice Lines are at 0% in Settings."
      : !state.settings.music && MUSIC_OFF_NOTE;
  const note = off ? `<p class="gallery-note">${esc(off)}</p>` : "";
  if (voice)
    return (
      note +
      galleryVoices()
        .filter(([, list]) => list.length)
        .map(
          ([title, list]) =>
            `<section class="gallery-section"><h3>${esc(title)}</h3><div class="gallery-voices">${list.map((voice) => `<button type="button" class="gallery-voice" data-do="gallery-voice" data-path="${esc(voice.path)}" aria-pressed="${voice.path === galleryVoicePath}"><span class="gallery-play" aria-hidden="true"></span><span>${esc(voice.label)}</span></button>`).join("")}</div></section>`,
        )
        .join("")
    );
  const tracks = (content.soundtrack || [])
    .map(
      (track) =>
        `<button type="button" class="gallery-track" data-do="gallery-music" data-track="${esc(track.id)}"><span class="gallery-play" aria-hidden="true"></span><span class="gallery-track-text"><b>${esc(track.title)}</b><small>${esc(track.game)}</small></span></button>`,
    )
    .join("");
  return `${note}<section class="gallery-section"><div class="gallery-tracks">${tracks}</div></section>`;
}
// Images load lazily (loading="lazy"): only the tiles near the view are fetched and decoded, and only the open sub tab is built.
function galleryImagesPane() {
  // One titled Gallery section.
  const section = (title, body) =>
    `<section class="gallery-section"><h3>${esc(title)}</h3>${body}</section>`;
  // Portraits and backgrounds open the large viewer (galleryViewer): each tile is a button, so touch, mouse, keyboard and
  // controller all reach it, and the viewer reads the tile's entry from galleryViewItems.
  galleryViewItems = [];
  // A grid of viewer buttons; data-view is the tile's index in galleryViewItems.
  const pictures = (list, kind) =>
    `<div class="gallery-${kind}s">${list
      .map((picture) => {
        const index = galleryViewItems.push({ ...picture, kind }) - 1;
        return `<button type="button" class="gallery-${kind}" data-do="gallery-view" data-view="${index}" aria-label="${esc(picture.name)}"><span class="gallery-${kind}-art"><img src="${esc(picture.src)}" alt="" loading="lazy" decoding="async"></span><span class="gallery-caption">${esc(picture.name)}</span></button>`;
      })
      .join("")}</div>`;
  if (gallerySub.images === "sleeves") {
    // One sleeve picture with its name (sleeves are plain figures, not opened in the viewer).
    const tile = (key) =>
      `<figure class="gallery-sleeve"><div class="gallery-sleeve-art"><img src="${sleeveImage(content, key)}" alt="" loading="lazy" decoding="async"></div><figcaption>${esc(sleeveName(content, key))}</figcaption></figure>`;
    return (
      section(
        "Duelist sleeves",
        `<div class="gallery-sleeves">${(content.playable || []).map(tile).join("")}</div>`,
      ) +
      section(
        "Card sleeves",
        `<div class="gallery-sleeves">${(content.cardSleeves || []).map((sleeve) => tile(sleeve.id)).join("")}</div>`,
      )
    );
  }
  if (gallerySub.images === "backgrounds") {
    const groups = galleryBackgroundGroups(content, duelScenes);
    return (
      section("Duel backgrounds", pictures(groups.duel, "backdrop")) +
      section("Character backgrounds", pictures(groups.characters, "backdrop"))
    );
  }
  const groups = galleryPortraitGroups(content);
  return (
    section("Characters", pictures(groups.characters, "portrait")) +
    section(
      "Opponents",
      groups.tiers
        .map(
          ([tier, list]) =>
            `<h4>${esc(tier)}</h4>${pictures(list, "portrait")}`,
        )
        .join(""),
    ) +
    section("Other", pictures(groups.others, "portrait"))
  );
}
// Draws the Gallery screen; sends the player back to the title while it is still locked.
function renderGallery() {
  if (!state.profile.gallery_unlocked) {
    go("title");
    return;
  }
  const tabs = [
    ["audio", "Audio"],
    ["images", "Images"],
  ];
  shell(
    "Gallery",
    `<div class="gallery-page"><nav class="gallery-tabs" role="tablist" aria-label="Gallery sections">${tabs.map(([tabKey, label]) => `<button type="button" role="tab" data-do="gallery-tab" data-tab="${tabKey}" aria-selected="${tabKey === galleryTab}" class="${tabKey === galleryTab ? "active" : ""}">${esc(label)}</button>`).join("")}</nav><div class="scroll gallery-pane" role="tabpanel"><nav class="duel-set-tabs gallery-subtabs" role="tablist" aria-label="Gallery categories">${GALLERY_SUBTABS[galleryTab].map(([tabKey, label]) => `<button type="button" role="tab" data-do="gallery-sub" data-sub="${tabKey}" aria-selected="${tabKey === gallerySub[galleryTab]}" class="${tabKey === gallerySub[galleryTab] ? "active" : ""}">${esc(label)}</button>`).join("")}</nav>${galleryTab === "images" ? galleryImagesPane() : galleryAudioPane()}</div>${playerBarMarkup}</div>`,
    "",
    "gallery-screen",
  );
  syncGalleryPlaying();
}
const syncGalleryPlayer = installGalleryPlayer(music, () =>
  screen === "gallery"
    ? {
        bar: app.querySelector(".gallery-player"),
        track: content.soundtrack?.find((track) => track.id === galleryTrack),
        playing: galleryPlays(),
      }
    : null,
);
const galleryPlays = () => !galleryPaused && !!state.settings.music;
// Plays a song of the Gallery's list; paused: keeps it loaded and silent.
function playGalleryTrack(id, paused = false) {
  if (!state.settings.music) toast(MUSIC_OFF_NOTE);
  galleryTrack = id;
  galleryPaused = paused;
  track(screenMusic());
  syncGalleryPlaying();
}
// Marks the Gallery's song (aria-current), what plays (aria-pressed) and redraws the player bar.
function syncGalleryPlaying() {
  if (screen !== "gallery") return;
  for (const b of app.querySelectorAll('[data-do="gallery-music"]')) {
    const chosen = b.dataset.track === galleryTrack;
    b.setAttribute("aria-current", String(chosen));
    b.setAttribute("aria-pressed", String(chosen && galleryPlays()));
  }
  syncGalleryPlayer();
  for (const b of app.querySelectorAll('[data-do="gallery-voice"]'))
    b.setAttribute("aria-pressed", String(b.dataset.path === galleryVoicePath));
}
// Stops the Gallery voice line and updates the buttons.
function stopGalleryVoice() {
  galleryVoice?.pause();
  galleryVoicePath = "";
  syncGalleryPlaying();
}
// Plays a Gallery voice line, or stops it when the same line is tapped again.
function playGalleryVoice(path) {
  if (path === galleryVoicePath) {
    stopGalleryVoice();
    return;
  }
  if (!galleryVoice) {
    galleryVoice = new Audio();
    galleryVoice.addEventListener("ended", () => {
      galleryVoicePath = "";
      syncGalleryPlaying();
    });
  }
  galleryVoice.pause();
  galleryVoicePath = path;
  galleryVoice.src = assetURL(path);
  galleryVoice.load();
  balancedVolume(galleryVoice, (state.settings.voice || 0) / 100, 1.4);
  galleryVoice.play().catch(() => {});
  syncGalleryPlaying();
}
// Gallery viewer (the dev's Discord #feedback idea, approved by the user 2026-12-09): a portrait or background opens big in
// the usual window (Close, tap outside, Back/Esc and the controller's B close it). A duel background plays its clip the way
// the duel does, unless the duel would show it still (simple backgrounds, Performance or Compatibility mode, reduced
// motion). The clip comes from background-assets' cache and is only fetched when the window opens; closing the window
// stops it. A portrait shows a short info panel about the character when gallery-character-info.json has one: every
// fact there is paraphrased from Yugipedia and the entry links its page. Characters the wikis have nothing on (the game's
// own duelists, monsters) show the portrait alone. The file is read the first time a portrait opens, then kept.
let galleryInfo = null;
// Loads gallery-character-info.json once (the credits/source text) and caches the promise.
function loadGalleryInfo() {
  return (galleryInfo ??= fetch("gallery-character-info.json")
    .then((response) => {
      if (!response.ok) throw Error("HTTP " + response.status);
      return response.json();
    })
    .catch((error) => {
      galleryInfo = null;
      throw error;
    }));
}
// True when animated backgrounds are off (simple backgrounds or performance mode), so the viewer shows stills.
const galleryStill = () =>
  !!(
    state.settings.simpleBackgrounds ||
    state.settings.performanceMode ||
    compatibilityEnabled() ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
// Markup of one image's credit line (source host name and link).
function galleryInfoMarkup(x) {
  let host = "";
  try {
    host = new URL(x.source).hostname.replace(/^www\./, "");
  } catch {}
  // A titled list, or nothing when there are no items.
  const list = (title, items) =>
    items?.length
      ? `<h3>${esc(title)}</h3><ul data-no-i18n>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`
      : "";
  return `${x.who ? `<p class="gallery-info-who" data-no-i18n>${esc(x.who)}</p>` : ""}${list("First appearance", x.first)}${list("Notable duels", x.duels)}${host ? `<small class="gallery-info-source"><span>Source</span> <a href="${esc(x.source)}" target="_blank" rel="noopener noreferrer" data-no-i18n>${esc(host)}</a></small>` : ""}`;
}
// Opens the full-screen Gallery viewer on item n (image, or a looping background clip).
function openGalleryViewer(index) {
  const item = galleryViewItems[index];
  if (!item) return;
  const clip = !!item.scene && !galleryStill();
  const art = clip
    ? `<video class="gallery-viewer-video" muted playsinline loop preload="none" poster="${esc(item.src)}" aria-label="${esc(item.name)}"></video>`
    : `<img src="${esc(item.src)}" alt="${esc(item.name)}" decoding="async">`;
  dialog(
    item.name,
    `<div class="gallery-viewer gallery-viewer-${esc(item.kind)}"><div class="gallery-viewer-art">${art}</div>${item.kind === "portrait" ? '<section class="gallery-info" data-gallery-info aria-live="polite" hidden></section>' : ""}</div>`,
  );
  if (clip) {
    const video = modal.querySelector(".gallery-viewer-video");
    video.muted = true;
    // When the viewer closes, stops the clip and drops its source so the video stops loading.
    const stop = () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
    modal.addEventListener("close", stop, { once: true });
    preloadBackground(backgroundSpec(item.scene))
      .then((url) => {
        if (!url || !video.isConnected || !modal.open) return;
        video.src = url;
        video.play().catch(() => {});
      })
      .catch(() => {
        /* The still frame stays. */
      });
  }
  if (item.kind === "portrait")
    loadGalleryInfo()
      .then((data) => {
        const box = modal.querySelector("[data-gallery-info]"),
          x = data?.characters?.[item.name];
        if (!box || !x) return;
        box.innerHTML = galleryInfoMarkup(x);
        box.hidden = false;
        modal.querySelector(".gallery-viewer")?.classList.add("has-info");
      })
      .catch(() => {});
}
// Leaving the Gallery hands the music back to the screen and stops a voice line.
function leaveGallery() {
  galleryTrack = null;
  galleryPaused = false;
  if (galleryVoicePath) stopGalleryVoice();
}
// Stops a Gallery voice line when the tab is hidden.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && galleryVoicePath) stopGalleryVoice();
});

let shopVisitKey = "",
  shopkeeperTaps = 0,
  shopkeeperRightClicks = 0,
  shopkeeperRightClickTimer = 0,
  shopkeeperShrinking = false,
  shopkeeperSmall = false,
  shopkeeperShrinkAnimation = null;

function resetShopkeeperRightClicks() {
  clearTimeout(shopkeeperRightClickTimer);
  shopkeeperRightClickTimer = 0;
  shopkeeperRightClicks = 0;
}
function cancelShopkeeperShrink() {
  if (shopkeeperShrinkAnimation) {
    shopkeeperShrinkAnimation.cancel();
    shopkeeperShrinkAnimation = null;
  }
  shopkeeperShrinking = false;
}

// Places the shopkeeper picture for the current shop layout and moves his speech bubble (keeperTalk) with him.
function positionShopkeeper() {
  if (screen !== "shop") return;
  const root = app.querySelector(".shop-compact"),
    aside = root?.querySelector(".shop-layout>aside"),
    keeper = root?.querySelector(".secret-shopkeeper");
  if (!root || !aside || !keeper) return;
  const relicless = state?.run?.challenge_level === -1,
    landscape = matchMedia("(orientation: landscape)").matches;
  if (relicless) {
    if (keeper.parentElement !== root) root.append(keeper);
    // Portrait hides him, except in Copycat's first loadout and Dueling Engine's empty shop, where he stands
    // on the counter behind the Coin scorecard and Relics buttons (user, 2026-11-21).
    if (!landscape && root.classList.contains("relic-only-shop")) {
      const counterTop =
          root.querySelector(".shop-counter")?.getBoundingClientRect().top ||
          window.innerHeight,
        topBar =
          root.querySelector(".run-strip,.page>header")?.getBoundingClientRect()
            .bottom || 0;
      // Measured in screen pixels; UI Scale zooms the page, so the style values are divided by that zoom.
      const zoom =
        parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
      const height = Math.max(
          0,
          Math.min(
            counterTop * 0.54,
            counterTop - topBar - 12,
            window.innerWidth / 0.94,
          ),
        ),
        width = height * 0.94;
      Object.assign(keeper.style, {
        position: "fixed",
        display: "block",
        top: `${(counterTop - height) / zoom}px`,
        left: `${(window.innerWidth * 0.48 - width / 2) / zoom}px`,
        right: "auto",
        bottom: "auto",
        width: `${width / zoom}px`,
        height: `${height / zoom}px`,
        margin: "0",
        padding: "0",
        border: "0",
        borderRadius: "0",
        background: "transparent",
        transform: "none",
        zIndex: "0",
        pointerEvents: "none",
      });
      keeperTalk.place();
      return;
    }
    if (!landscape) {
      keeper.style.display = "none";
      keeperTalk.hush();
      return;
    }
    const viewportHeight = pageHeight(),
      sourceRatio = 561 / 592;
    let targetTop, center;
    const asideRect = pageRect(aside),
      relicButton = aside.querySelector(
        '.shop-reference-buttons [data-do="relic-ledger"]',
      ),
      relicRect = relicButton && pageRect(relicButton);
    const legacyTopInset =
      (24 / 592) * (0.94 / sourceRatio) + (1 - 0.94 / sourceRatio) / 2;
    const height = shopkeeperSmall
        ? Math.min(230, viewportHeight)
        : viewportHeight / (2 * (1 - legacyTopInset)),
      width = height * 0.94;
    targetTop = viewportHeight - height;
    center = relicRect
      ? (relicRect.left + relicRect.right) / 2
      : asideRect.left + asideRect.width / 2;
    root.classList.remove("desktop-shopkeeper-anchored");
    Object.assign(keeper.style, {
      position: "fixed",
      display: "block",
      top: `${targetTop}px`,
      left: `${center - width / 2}px`,
      right: "auto",
      bottom: "0px",
      width: `${width}px`,
      height: `${height}px`,
      margin: "0",
      padding: "0",
      border: "0",
      borderRadius: "0",
      background: "transparent",
      transform: "none",
      zIndex: "0",
      pointerEvents: "none",
    });
    keeperTalk.place();
    return;
  }
  root.classList.remove("desktop-shopkeeper-anchored");
  const counter = root.querySelector(".shop-counter");
  const shelf = aside.querySelector(".relics");
  if (counter && keeper.parentElement !== counter) counter.prepend(keeper);
  keeper.removeAttribute("style");
  keeper.style.pointerEvents = "none";
  if (counter && shelf) {
    const counterRect = pageRect(counter),
      shelfRect = pageRect(shelf);
    keeper.style.setProperty(
      "--shopkeeper-shelf-offset",
      `${Math.max(0, counterRect.bottom - shelfRect.top)}px`,
    );
    keeper.style.setProperty(
      "--shopkeeper-shelf-drop",
      `${Math.max(0, shelfRect.top - counterRect.bottom)}px`,
    );
  }
  keeperTalk.placeHitArea(keeper);
  keeperTalk.place();
}
function shrinkShopkeeper() {
  if (
    screen !== "shop" ||
    state?.run?.challenge_level !== -1 ||
    shopkeeperShrinking ||
    shopkeeperSmall
  )
    return;
  const keeper = app.querySelector(".secret-shopkeeper"),
    img = keeper?.querySelector("img");
  if (!img) return;
  shopkeeperShrinking = true;
  playUISound("shopkeeper-laugh.mp3", { spoken: true });
  const scale = Math.min(1, 230 / Math.max(230, pageRect(keeper).height));
  const animation = (shopkeeperShrinkAnimation = img.animate(
    [{ transform: "scale(1)" }, { transform: `scale(${scale})` }],
    { duration: 1800, easing: "ease-in", fill: "forwards" },
  ));
  animation.finished
    .then(() => {
      if (shopkeeperShrinkAnimation !== animation) return;
      shopkeeperSmall = true;
      shopkeeperShrinking = false;
      shopkeeperShrinkAnimation = null;
      animation.cancel();
      img.style.transform = "none";
      positionShopkeeper();
    })
    .catch(() => {
      if (shopkeeperShrinkAnimation === animation)
        shopkeeperShrinkAnimation = null;
      shopkeeperShrinking = false;
    });
}

// Keeps the shop's side panel positioned on resize and scroll (positionShopkeeper).
window.addEventListener(
  "resize",
  () => requestAnimationFrame(positionShopkeeper),
  { passive: true },
);
window.visualViewport?.addEventListener(
  "resize",
  () => requestAnimationFrame(positionShopkeeper),
  { passive: true },
);
window.addEventListener(
  "scroll",
  () => requestAnimationFrame(positionShopkeeper),
  { passive: true, capture: true },
);
window.visualViewport?.addEventListener(
  "scroll",
  () => requestAnimationFrame(positionShopkeeper),
  { passive: true },
);

document.addEventListener(
  "pointerdown",
  (e) => {
    const keeper = e.target.closest(".secret-shopkeeper");
    if (
      screen !== "shop" ||
      state?.run?.challenge_level !== -1 ||
      !keeper ||
      e.pointerType !== "mouse" ||
      e.button !== 2
    ) {
      resetShopkeeperRightClicks();
      return;
    }
    e.preventDefault();
    shopkeeperRightClicks++;
    clearTimeout(shopkeeperRightClickTimer);
    if (shopkeeperRightClicks >= 5) {
      resetShopkeeperRightClicks();
      shrinkShopkeeper();
      return;
    }
    shopkeeperRightClickTimer = setTimeout(resetShopkeeperRightClicks, 3000);
  },
  true,
);
document.addEventListener(
  "contextmenu",
  (e) => {
    if (
      screen === "shop" &&
      state?.run?.challenge_level === -1 &&
      e.target.closest(".secret-shopkeeper")
    )
      e.preventDefault();
  },
  true,
);

async function copycatSecret() {
  if (selected !== 37 || secretPlaying) return;

  if (++copycatTaps < 10) return;

  copycatTaps = 0;
  secretPlaying = true;
  busy = true;

  // It takes a free save slot and never overwrites a saved run; with all three slots full it says so (Discord 2026-11-28).
  try {
    await meerkatSecretAnimation();
    await command("secret-champion");
    await startDuel(false, 0);
  } catch (error) {
    toast(error.message);
  } finally {
    secretPlaying = false;
    busy = false;
  }
}

async function meerkatSecretAnimation() {
  const overlay = document.createElement("div");
  overlay.className = "meerkat-overlay";
  document.body.append(overlay);

  try {
    for (const left of [0, 50, 25]) {
      const img = document.createElement("img");
      img.src = "assets/Meerkat.png";
      img.style.left = left + "%";
      overlay.append(img);
      await img.animate(
        [
          { transform: "translateY(105%)" },
          { transform: "translateY(0)", offset: 0.15 },
          { transform: "translateY(0)", offset: 0.85 },
          { transform: "translateY(105%)" },
        ],
        { duration: 2000, easing: "ease-in-out", fill: "forwards" },
      ).finished;
      img.remove();
    }
  } finally {
    overlay.remove();
  }
}

async function shopkeeperSecret() {
  if (screen !== "shop" || secretPlaying || tagUI) return;

  // Every poke gets a complaint; the tenth still opens the secret.
  if (++shopkeeperTaps < 10) {
    keeperTalk.say("poke");
    return;
  }

  shopkeeperTaps = 0;
  keeperTalk.hush();
  secretPlaying = true;
  busy = true;

  try {
    await meerkatSecretAnimation();
    await command("sleeve-mark", "solomon");
    await command("secret-relicless");
    await startDuel(false, 0);
  } catch (error) {
    toast(error.message);
  } finally {
    secretPlaying = false;
    busy = false;
  }
}

// Draws the duelist selection screen: portrait carousel, difficulty level, variant, loadout and start buttons.
function renderCharacters() {
  selectedLevels[selected] = rememberedLevel(state.profile, selected);

  const base = content.characters[selected],
    variantUnlocked = alternateUnlocked(state.profile, selected);

  if (
    !loadoutUnlocked(
      state.profile,
      selected,
      selectedVariants[selected] || 0,
      base,
    )
  )
    selectedVariants[selected] = 0;

  const duelist = loadoutCharacter(base, selectedVariants[selected] || 0),
    locked = !state.profile.unlocked.includes(selected),
    row = state.achievements.find((a) => a.id === "character:" + selected);

  const packs =
    duelist.copycat || duelist.engine_deck
      ? []
      : duelist.random_packs
        ? []
        : duelist.starting_packs || [
            duelist.pack,
            duelist.pack,
            duelist.pack,
            duelist.pack,
          ];

  const relic = duelist.starting_relic,
    info = relic === "none" ? null : content.artifactInfo[relic],
    relicName =
      relic === "random"
        ? "Random relic"
        : relic === "random_archetype" || relic === "random_pack_archetype"
          ? "Random archetype relic"
          : relic === "none"
            ? "No relic"
            : content.artifacts[relic]?.[0] || "",
    relicText =
      relic === "random"
        ? "A different relic is rolled for each new run."
        : relic === "random_archetype"
          ? "Start with a random relic that adds cards from an archetype to shop stock."
          : relic === "random_pack_archetype"
            ? "Start with 4 copies of one random character pack and a relic for an archetype in that pack."
            : relic === "none"
              ? "The Dueling Engine starts with no relic."
              : content.artifacts[relic]?.[2] || "";
  // A mod's more starting relics (mod_hooks._starting_relics): named under the starting relic.
  const moreRelics = (duelist.more_starting_relics || []).map((k) =>
    k === "random"
      ? "a random relic"
      : String(k).startsWith("random_")
        ? "a random archetype relic"
        : content.artifacts[k]?.[0] || k,
  );

  const packArt = packs.length
    ? packs
        .map(
          (pid, index) =>
            `<img src="assets/packs/${pid}.jpg" style="--n:${index}" alt="${esc(packInfo(pid)?.name)}" title="${esc(packSummary(content, pid))}" data-do="inspect-pack" data-pack="${pid}" role="button" tabindex="0">`,
        )
        .join("")
    : `<img src="assets/card-back.jpg" style="--n:1" alt="${duelist.copycat ? "Borrowed deck" : duelist.engine_deck ? "Victory deck choices" : "Random boosters"}"><span>${duelist.copycat ? "Borrowed deck" : duelist.engine_deck ? "Victory deck choices" : "4 random packs"}</span>`;

  const modded = hasModDuelists(content);
  const markup = `<div class="char-layout${modded ? " has-roster-tools" : ""}">${modded ? rosterFilterMarkup(state.profile, content.playable) : ""}<div class="roster${content.playable.length > 36 ? " roster-many" : ""}" style="--roster-rows:${Math.min(6, Math.ceil(content.playable.length / 6))}">${content.playable
    .map((i) => {
      const x = content.characters[i];
      return `<button class="portrait ${i === selected ? "selected" : ""} ${(state.profile.character_levels?.[i] ?? -1) >= 5 ? "golden-complete" : ""} ${state.profile.unlocked.includes(i) ? "" : "locked"}" data-character="${i}" data-standing="${duelistStanding(state.profile, i)}" data-completed-level="${Math.min(6, state.profile.character_levels?.[i] ?? -1)}" aria-label="${esc(x.name)}${(state.profile.character_levels?.[i] ?? -1) >= 5 ? " — Level " + state.profile.character_levels[i] + " completed" : ""}"><img loading="lazy" src="assets/${x.sprite}" alt="">${hasReliclessClear(state.profile, i) ? '<i class="relicless-clear-star" role="img" aria-label="Challenge Level -1 completed" title="Challenge Level -1 completed">&#9733;</i>' : ""}${hasEasyClear(state.profile, i) ? '<i class="easy-clear-flower" role="img" aria-label="Completed in Easy mode" title="Completed in Easy mode"></i>' : ""}<span>${esc(x.name)}</span></button>`;
    })
    .join(
      "",
    )}${modded ? ROSTER_EMPTY : ""}</div><div class="duelist-selection"><aside class="char-details"><div class="duelist-hero" ${duelist.copycat ? 'data-do="copycat-secret"' : ""} style="background-image:url('assets/${duelist.background || `character-backgrounds/${selected}.jpg`}')"><img src="assets/${duelist.sprite}" alt="${esc(duelist.name)}"><h2>${esc(duelist.name)}</h2>${btn("Character settings", "character-settings", "", "char-settings-gear")}<button class="level-badge" data-challenge-level="${selectedLevels[selected] ?? 0}" data-do="levels" aria-label="Choose challenge level">LVL<strong>${selectedLevels[selected] || 0}</strong></button></div>${loadoutSelector({ profile: state.profile, character: selected, base, variant: selectedVariants[selected] || 0, esc, attr: (variant) => `data-do="choose-variant" data-variant="${variant}"` })}${duelist.engine_deck ? `<p class="engine-character-description engine-tagline">${selectedVariants[selected] ? "All decks are mine!" : "Your decks are mine!"}</p>` : ""}${
    duelist.engine_deck
      ? ""
      : `${duelist.copycat ? '<h3 class="loadout-heading">BORROWED DECK</h3>' : ""}<div class="duelist-loadout"><div class="draft-pack-fan">${packArt}</div><div class="signature-cards${duelist.cards.length > 4 ? " two-rows" : ""}" style="--sig-cols:${Math.ceil(duelist.cards.length / 2)}">${duelist.cards
          .map((name) => {
            const id = content.cards.find((x) => x.name === name)?.id;
            return `<button data-inspect="${id}" aria-label="Inspect ${esc(name)}"><img src="${image(id)}" alt="${esc(name)}"></button>`;
          })
          .join(
            "",
          )}</div></div><div class="starting-relic"><div class="starting-relic-art">${info ? relicArtwork(relicImage(info.art)) : relic === "none" ? "" : '<img class="random-relic" src="assets/card-back.jpg" alt="Random relic">'}</div><div><h3>${esc(relicName)}</h3><p>${esc(relicText)}</p>${moreRelics.length ? `<p>Also starts with ${esc(moreRelics.join(", "))}.</p>` : ""}</div></div>`
  }${duelist.copycat ? '<p class="duelist-special">Opponent deck + one Copycat. Relics only.</p>' : ""}</aside>${locked && row?.description ? btn(esc(row.description), "new", "disabled", "start-run start-run-unlock") : btn(locked ? "LOCKED" : "START RUN", "new", locked ? "disabled" : "", "start-run")}</div></div>`;
  // Picking another duelist swaps only the details panel; rebuilding the roster reloaded every portrait and flickered the screen (2026-11-05).
  const layout =
      screen === "characters" &&
      app.querySelector(".character-select-page .char-layout"),
    panel = layout?.querySelector(":scope>.duelist-selection");
  if (panel && layout.querySelector(".roster")) {
    const template = document.createElement("template");
    template.innerHTML = markup;
    const next = template.content.querySelector(".duelist-selection");
    if (next) {
      panel.replaceWith(next);
      layout
        .querySelectorAll(".roster .portrait")
        .forEach((b) =>
          b.classList.toggle("selected", +b.dataset.character === selected),
        );
      return;
    }
  }
  shell(
    "Choose a duelist",
    markup,
    btn("Random character", "random-character", "", "random-character-button"),
    "character-select-page",
  );
}

// Window listing the save slots, to pick one to resume or to start a new run in.
function showRunSlots(
  newRun = false,
  title = newRun ? "Choose a save slot" : "Resume a saved run",
) {
  dialog(title, runSlotsMarkup(state.slots, { content, newRun }));
}

// Difficulty before the save slot (user's pick 2026-11-24, option D): Normal is the main choice on the right; Easy
// (easy_mode.py) is a small, quiet button on the left.
let newRunEasy = false,
  newRunMode = "";
// Modes from mods (mod-modes-ui.js, modes.json) sit under Easy; Easy's row follows a mod's tuning.
async function newRun() {
  const level = selectedLevels[selected] || 0;
  dialog(
    "New run",
    `<div class="difficulty-choice">${easyRowMarkup(content)}${modeRowsMarkup(content)}<div class="difficulty-or" role="separator">or</div><div class="difficulty-normal-row"><button class="difficulty-level" data-do="difficulty-level" title="Choose challenge level" aria-label="Choose challenge level">${levelBadge(level)}<small>Challenge level</small></button><button class="difficulty-normal primary" data-do="difficulty" data-easy="0">Start a normal run</button></div></div>`,
  );
}
// The save slot list for another run with the duelist, loadout and mode of a finished run.
function askSameDuelistRun(run, level) {
  selected = run.character;
  selectedLevels[selected] = level;
  selectedVariants[selected] = run.variant || 0;
  newRunEasy = !!run.easy;
  newRunMode = run.mode || "";
  if (runModeName(run, content)) showRunSlots(true);
  else showRunSlots(true, `Start a new run on Level ${level}?`);
}
// Warns that Easy mode disables unlocks and achievements before starting the run.
function confirmEasyRun() {
  dialog(
    "Easy mode",
    `<p class="difficulty-confirm">You're about to play on Easy mode. All unlocks and achievements are disabled on Easy mode. Continue?</p><div class="difficulty-confirm-actions">${btn("Back", "new")}${btn("Continue", "difficulty", 'data-easy="1"', "primary")}</div>`,
  );
}

// One new run per pick: a second slot tapped before the first run is created would start a second run (2026-11-03).
let startingRun = false;
// Starts a new run for the selected duelist/level/variant in a slot (replace = overwrite the slot); guarded against double taps.
async function beginNew(slot, replace = false) {
  if (startingRun) return;
  startingRun = true;
  modal
    .querySelectorAll('.save-slot,[data-do="confirm-new"]')
    .forEach((b) => (b.disabled = true));
  try {
    shopSelection.clear();
    // Creates the run in the Python backend (command 'new') with the duelist, level, loadout and mode picked.
    const start = () =>
      command("new", {
        character: selected,
        level: selectedLevels[selected] || 0,
        variant: selectedVariants[selected] || 0,
        slot,
        replace,
        easy: newRunEasy,
        ...(newRunMode ? { mode: newRunMode } : {}),
      });
    if (
      content.characters[selected]?.alternate?.randomized &&
      (selectedVariants[selected] || 0) === 1
    ) {
      await hatLoading(
        async () => {
          await start();
          await drawRandomCards(state.run.pool);
        },
        { title: "RANDOMIZING CARDS", minimum: 1200 },
      );
      skipHatOnce = true;
    } else await start();
  } catch (error) {
    modal
      .querySelectorAll('.save-slot,[data-do="confirm-new"]')
      .forEach((b) => (b.disabled = false));
    throw error;
  } finally {
    startingRun = false;
  }
  modal.close();
  if (fixedDeck(state.run, character())) go("routes");
  else
    await characterEntrance(app.querySelector(".duelist-hero>img"), () => {
      go("draft");
      if (state.run.packs.length) openDraftPack(0, false);
      else showStartingDeck();
    });
}
// Hidden restart for keyboards (user, 2026-11-15): hold R for 3 seconds to start the run again with the same duelist,
// variant and level. Only until the first duel ends (first loop, no duel won or lost); the backend checks it too.
// Later in the run (user, 2026-12-19: "if it's done after the first duel, pop up a confirmation window first"): R still
// works, and asks first (restartLater).
function canRestartRun() {
  const run = state?.run;
  return (
    !!run &&
    !tagUI &&
    !lesson &&
    !sandbox &&
    !["gameover", "complete"].includes(run.stage) &&
    !run.secret_challenge &&
    ["draft", "routes", "duel"].includes(screen)
  );
}
const restartLater = () => {
  const r = state?.run;
  return !!r && (!!r.loop || r.round > 0);
};
function quickRestart() {
  if (!canRestartRun()) return;
  if (!restartLater())
    return void restartRun().catch((error) => toast(error.message));
  if (modal.open) return;
  dialog(
    "Restart the run?",
    `<p>Start this run again from the beginning with the same duelist, variant and level? This run's progress is lost.</p><div class="difficulty-confirm-actions">${btn("Cancel", "close")}${btn("Restart", "restart-run-confirm", "", "primary")}</div>`,
  );
}
let restartHold = null,
  restartTimes = [];
// Cancels the press-and-hold timer of the Restart button.
const stopRestartHold = () => {
  clearTimeout(restartHold);
  restartHold = null;
};
// Hold the Restart hotkey to restart the run (cancelled by key release or window blur).
document.addEventListener("keydown", (e) => {
  if (
    !hotkeys.matches("run.restart", e) ||
    e.repeat ||
    !hotkeys.plain(e) ||
    hotkeys.capturing() ||
    restartHold ||
    hotkeys.typing(e.target) ||
    !canRestartRun()
  )
    return;
  // Or three presses in a row (restart-presses.js, Discord Dec 15).
  const press = restartPress(restartTimes, performance.now());
  restartTimes = press.times;
  if (press.fire) {
    quickRestart();
    return;
  }
  restartHold = setTimeout(() => {
    restartHold = null;
    quickRestart();
  }, 3000);
});
document.addEventListener("keyup", (e) => {
  if (hotkeys.matches("run.restart", e)) stopRestartHold();
});
addEventListener("blur", stopRestartHold);
// Restarts the current run with the same duelist, variant and level (only allowed before the first duel is finished).
async function restartRun() {
  if (startingRun) return;
  startingRun = true;
  try {
    clearTimeout(aiTimer);
    if (engine) {
      engine.destroy();
      engine = null;
      snapshot = null;
    }
    busy = false;
    if (modal.open) modal.close();
    shopSelection.clear();
    const run = state.run;
    selected = run.character;
    // Restarts with the same setup; a randomized loadout then draws its new random cards behind a loading screen.
    const start = () => command("restart-run", { confirmed: true });
    if (
      content.characters[run.character]?.alternate?.randomized &&
      (run.variant || 0) === 1
    ) {
      await hatLoading(
        async () => {
          await start();
          await drawRandomCards(state.run.pool);
        },
        { title: "RANDOMIZING CARDS", minimum: 1200 },
      );
      skipHatOnce = true;
    } else await start();
  } finally {
    startingRun = false;
  }
  toast("Run restarted.");
  if (fixedDeck(state.run, character())) go("routes");
  else {
    go("draft");
    if (state.run.packs.length) openDraftPack(0, false);
    else showStartingDeck();
  }
}
// Window showing the preconstructed starting deck the run was given.
function showStartingDeck() {
  const deck = content.preconstructedDecks.find(
    (deck) => deck.id === state.run.engine_deck,
  );
  if (deck)
    dialog(
      "Starting deck",
      `<div class="starting-deck"><img src="assets/decks/${deck.art}.jpg" alt=""><h3>${esc(deck.name)}</h3><p>${deck.cards.length} cards. Tap the cards to change your deck.</p></div>`,
    );
}

// Random Packs (user, 2026-11-15): a short hat animation hides the drawing of their cards (at least 1 s, and until every
// picture is ready). skipHat: the "Randomizing cards" screen has just drawn them.
let skipHatOnce = false;
// Shows a pack opening (skipping the hat animation once when asked) and calls done afterwards.
function presentPacks(packs, done = () => {}, owned = null) {
  const ids = packs.flatMap((pack) => pack.cards || []),
    random = packs.some((pack) => pack.id === RANDOM_PACK.id);
  warmStyledCards(ids);
  if (random && skipHatOnce) {
    skipHatOnce = false;
    return drawRandomCards(ids).then(() => showPacks(packs, done, owned));
  }
  if (random || needsDrawing(ids))
    return hatLoading(drawRandomCards(ids)).then(() =>
      showPacks(packs, done, owned),
    );
  return showPacks(packs, done, owned);
}
// The pack opening presentation: music, the theatre dialog with each pack's cards; done runs when closed.
function showPacks(packs, done, owned) {
  stopPackSounds();
  packPresentation = true;
  track("packs");
  const packContent = packs.some((pack) => pack.id === RANDOM_PACK.id)
    ? { ...content, packs: [...content.packs, RANDOM_PACK] }
    : content;
  return openPacks({
    packs,
    content: packContent,
    image,
    inspect: inspectFromPacks,
    owned,
    skip: !!state.settings?.skipPackAnimations,
    sound: packSound,
    stopSound: stopPackSounds,
    done: () => {
      packPresentation = false;
      track(screenMusic());
      done();
    },
  });
}
// Absolute Random's free packs after a victory: opened once, as soon as the shop shows after the reward cards (also
// after a restart, if the app closed before they were opened).
let freePacksShowing = false;
// Opens packs the run was given for free (state.run.free_packs), unless another window is busy.
async function showFreePacks() {
  const packs = state.run?.free_packs;
  if (
    !packs?.length ||
    tagUI ||
    freePacksShowing ||
    state.run.reward_slots?.pending
  )
    return;
  freePacksShowing = true;
  try {
    await command("free-packs-seen");
    const misprints = packs.flatMap((pack) => pack.misprints || []);
    await presentPacks(packs, () => {
      if (misprints.length)
        dialog(
          "Your pack pulls",
          `<div class="misprints"><b>Faulty Printer misprints:</b>${misprints.map(misprintNoticeLine).join("")}</div>`,
        );
    });
  } finally {
    freePacksShowing = false;
  }
}

// Opens pack i and the packs after it from the draft screen's list of packs.
function openDraftPack(i, reveal) {
  const run = state.run;
  modal.close();
  presentPacks(
    run.packs
      .slice(i)
      .map((cards, offset) => ({ id: run.pack_ids[i + offset], cards })),
  );
}

const DRAFT_SORTS = [
  "Newest",
  "Default",
  "Name",
  "Type",
  "Attribute",
  "ATK",
  "DEF",
  "Level",
  "Randomized",
  "Oldest",
];
// Sort and Deck status stay as the player left them, across duels and runs (deck-sort-preference.js).
let draftTab = "All",
  draftSort = savedDeckSort(DRAFT_SORTS),
  draftDeck = savedDeckStatus();
// True when any deck-editor filter differs from its default (shows the reset button).
const draftFiltered = () =>
  draftTab !== "All" || draftSort !== "Newest" || draftDeck !== "First";
// After a duel only the type tab and the search reset; the reset button (all) also restores the default Sort and Deck status.
function resetDraftFilters(all = true) {
  draftTab = "All";
  delete deckSearches.draft;
  if (all) {
    draftSort = DEFAULT_DECK_SORT;
    draftDeck = DEFAULT_DECK_STATUS;
    rememberDeckSort({ sort: draftSort, status: draftDeck });
  }
}
// Deck first keeps the chosen sort inside each group.
function draftOrder(pool, selected) {
  const order = draftSorted(pool, selected);
  if (draftDeck === "Marked")
    return yesMarksFirst(order, state.run, (i) => pool[i]);
  if (draftDeck !== "First") return order;
  const inDeck = new Set(selected);
  return [
    ...order.filter((i) => inDeck.has(i)),
    ...order.filter((i) => !inDeck.has(i)),
  ];
}
// The sorted order is cached until a filter, the sort, the pool, relics or misprints change, so a tap on a 9,000-card
// collection doesn't sort it all again (Nori, 2026-11-16).
let draftSortCache = null;
// The pool's contents, not just its length: a new run with as many cards reused the last run's order (Chai, 2026-11-25:
// "sorted by ATK but it doesn't sort it that way"). Worked out once per pool array.
const poolPrints = new WeakMap();
// Cheap fingerprint of a run's card pool, used to know when the cached sort order is stale.
function poolPrint(pool) {
  const known = poolPrints.get(pool);
  if (known?.n === pool.length) return known.v;
  let hash = 0;
  for (let i = 0; i < pool.length; i++)
    hash = (Math.imul(hash, 31) + Number(pool[i])) | 0;
  poolPrints.set(pool, { n: pool.length, v: hash });
  return hash;
}
// The deck editor's card order for the current tab, sort, search and deck filter (cached, see draftSortCache).
function draftSorted(pool, selected, anyStatus = false) {
  const run = state.run,
    key = JSON.stringify([
      draftTab,
      draftSort,
      draftDeck,
      deckSearches.draft || null,
      pool.length,
      poolPrint(pool),
      anyStatus,
      anyStatus ||
      !(
        ["In", "Out"].includes(draftDeck) ||
        isModDeckKey(draftTab) ||
        isModDeckKey(draftSort)
      )
        ? ""
        : selected.join(","),
      deckStatsKey(run),
      cardMarkVersion(run),
    ]);
  if (draftSortCache?.key !== key) {
    const order = draftSortedFresh(pool, selected, anyStatus),
      marked = (i) => cardMark(run, pool[i]) === -1;
    draftSortCache = {
      key,
      order: [...order.filter((i) => !marked(i)), ...order.filter(marked)],
    };
  }
  return [...draftSortCache.order];
}
// The uncached sort/filter that draftSorted() caches.
function draftSortedFresh(pool, selected, anyStatus) {
  let base = pool
    .map((_, i) => i)
    .filter((i) => matchesSearch(card(pool[i]), "draft"));
  if (!anyStatus && (draftDeck === "In" || draftDeck === "Out")) {
    const inDeck = new Set(selected);
    base = base.filter((i) => inDeck.has(i) === (draftDeck === "In"));
  }
  // Card type bits as literals (1 monster, 2 spell, 4 trap, 64 fusion): tests run this function on its own.
  if (draftTab === "Monster")
    base = base.filter((i) => card(pool[i]).data.type & 1);
  else if (draftTab === "Spell")
    base = base.filter((i) => card(pool[i]).data.type & 2);
  else if (draftTab === "Trap")
    base = base.filter((i) => card(pool[i]).data.type & 4);
  else if (draftTab === "Extra")
    base = base.filter((i) => isExtraDeckCard(card(pool[i])));
  else if (isModDeckKey(draftTab)) base = modDeckFilter(draftTab, base) ?? base;
  if (isModDeckKey(draftSort)) {
    const sorted = modDeckSort(draftSort, base);
    if (sorted) return sorted;
  }
  const first = {},
    last = {};
  for (const i of base) {
    const name = card(pool[i]).name.toLowerCase();
    if (!(name in first)) first[name] = i;
    last[name] = i;
  }
  // Sort keys: cat = card kind (TYPE bits: 0 monster, 1 spell, 2 trap, 3 other), sub = monster Type, nameOf = name.
  const cat = (cardInfo) =>
      cardInfo.data.type & 1
        ? 0
        : cardInfo.data.type & 2
          ? 1
          : cardInfo.data.type & 4
            ? 2
            : 3,
    sub = (cardInfo) => String(cardInfo.race || ""),
    nameOf = (i) => card(pool[i]).name.toLowerCase();
  if (draftSort === "Default")
    return base.sort(
      (a, b) => frameLevelName(card(pool[a]), card(pool[b])) || a - b,
    );
  if (draftSort === "Randomized")
    return base.sort(
      (a, b) => randomizedFirst(card(pool[a]), card(pool[b])) || a - b,
    );
  if (draftSort === "Attribute")
    return attributeOrder(base, pool, card, state.run);
  if (draftSort === "Name")
    return base.sort((a, b) =>
      nameOf(a) < nameOf(b)
        ? -1
        : nameOf(a) > nameOf(b)
          ? 1
          : pool[a] - pool[b],
    );
  if (draftSort === "Type")
    return base.sort(
      (a, b) =>
        cat(card(pool[a])) - cat(card(pool[b])) ||
        sub(card(pool[a])).localeCompare(sub(card(pool[b]))) ||
        nameOf(a).localeCompare(nameOf(b)) ||
        a - b,
    );
  if (draftSort === "ATK" || draftSort === "DEF")
    return statOrder(
      base,
      pool,
      card,
      state.run,
      content.artifactInfo,
      draftSort === "DEF" ? 1 : 0,
    ); // Same Level: highest ATK first (Septarium, 2026-11-16), so Level 1-4 monsters line up by strength.
  if (draftSort === "Level") {
    const attacks = new Map(
      base.map((i) => [
        i,
        card(pool[i]).data.type & TYPE_MONSTER
          ? deckStats(card(pool[i]), state.run, i, content.artifactInfo)[0]
          : -1,
      ]),
    );
    return base.sort(
      (a, b) =>
        (card(pool[b]).level || 0) - (card(pool[a]).level || 0) ||
        attacks.get(b) - attacks.get(a) ||
        nameOf(a).localeCompare(nameOf(b)) ||
        a - b,
    );
  }
  if (draftSort === "Newest")
    return base.sort((a, b) => last[nameOf(b)] - last[nameOf(a)] || a - b);
  return base.sort((a, b) => first[nameOf(a)] - first[nameOf(b)] || a - b);
}

// Adds the golden-card style to pool cards the run turned golden.
function markGoldenCards(root, run) {
  const ids = [...(run.golden_cards || []), run.golden_card];
  for (const el of root.querySelectorAll("[data-pick]:not(.golden-card)"))
    if (ids.includes(run.pool[Number(el.dataset.pick)])) {
      el.classList.add("golden-card");
      el.insertAdjacentHTML(
        "beforeend",
        '<span class="golden-sleeve-mark" title="Golden Sleeve" aria-label="Golden Sleeve">★</span>',
      );
    }
}

// Completion on the title screen (user, 2026-11-23, option C): the share of achievements done, beside the version label;
// centred under the footer line in portrait. Rounded down, so 100% means every achievement.
function titleCompletion() {
  const all = (state.achievements || []).filter((a) => !a.testing);
  if (!all.length) return "";
  const done = all.filter((a) => a.done).length,
    pct = Math.floor((100 * done) / all.length);
  return `<small class="title-completion"><span class="title-completion-bar" aria-hidden="true"><i style="width:${pct}%"></i><em>${pct}%</em></span><b>${done}/${all.length} achievements</b></small>`;
}
let deckFillPicks = null;
// Deck builder rework (user, 2026-12-15; deck-bar.js). The page's top bar holds the seven filter boxes, clear search and
// clear all, the search box over the deck count, then LP and the menu buttons with the Next duel arrow under them. The
// row under it has ★ All, Deck status, Sort and the Attribute/Type counts. The type tabs became the frame box; they stay
// in the page, unseen, for the controller's shoulder buttons (stepTab) and for a mod's own tabs.
const draftCountMarkup = (r, main) => {
  const limit = copyLimitText(r);
  return `${main} / ${deckMinimum(r, character())}+ minimum main ${deckKindsMarkup(
    r.selected
      .map((i) => card(r.pool[i]))
      .filter((c) => c && !isExtraDeckCard(c))
      .map((c) => Number(c.data.type)),
  )} · ${extraDeckMarkup(r.selected.filter((i) => isExtraDeckCard(card(r.pool[i]))).length)} <span class="deck-copy-limit${limit === "Maximum three copies." ? " usual" : ""}">${limit}</span>`;
};
const draftTraitsMarkup = (r) =>
  state.settings.deckTraitCounts
    ? deckTraitsMarkup(
        r.selected
          .map((i) => card(r.pool[i]))
          .filter((c) => c && !isExtraDeckCard(c)),
      )
    : "";
function paintDraftCounts(r, main) {
  const count = document.querySelector(".draft-count");
  if (count) count.innerHTML = draftCountMarkup(r, main);
  const traits = document.querySelector(".deck-traits-line");
  if (traits) traits.innerHTML = draftTraitsMarkup(r);
}
deckBarHost("draft", {
  cards: () => (state.run ? state.run.pool.map(card) : []),
  render: () => {
    if (screen === "draft") renderDraft();
  },
  tab: () => draftTab,
  setTab: (t) => {
    draftTab = t;
  },
  tabs: modDeckTabList,
});
const desktopDeckToolbar = matchMedia(
  "(min-width: 1000px) and (orientation: landscape)",
);
desktopDeckToolbar.addEventListener("change", () => {
  if (screen === "draft") renderDraft();
});
// Draws the deck editor screen (card grid, deck counts, filters, slots, split view).
function renderDraft() {
  guessDraftSplit();
  const run = state.run,
    copy = fixedDeck(run, character()),
    main = mainDeckCount(run, card),
    minimum = deckMinimum(run, character()),
    short = !copy && main < minimum;
  const quickTypes = deckQuickTypes("draft"),
    inlineQuickTypes = desktopDeckToolbar.matches;
  const readOnly = copy
      ? character().copycat
        ? "Copycat’s borrowed deck is read-only."
        : run.round || run.loop
          ? "Fixed deck is read-only."
          : "Dueling Engine’s fixed starter deck is read-only."
      : "",
    notes =
      (readOnly ? `<p class="deck-read-only">${readOnly}</p>` : "") +
      bossCurseNote(run, curseIconFile);
  const extraView =
    draftTab === "Extra" || soleFilter(deckSearches.draft?.frame) === "fusion";
  shell(
    "Build your deck",
    `<div class="scroll draft-scroll">${modDeckSections("top", esc)}${inlineQuickTypes ? "" : quickTypes}<div class="draft-tabs deck-filter-row deck-sort-row${draftSplit ? " split" : ""}" ${draftSplit ? splitStyle(draftSplit).replace(/ data-split-deck="\d+"/, "") : ""}>${markAllMarkup()}<select data-draft-deck aria-label="Deck status">${DECK_STATUS_OPTIONS.map(([value, label]) => `<option value="${value}" ${value === draftDeck ? "selected" : ""}>${label}</option>`).join("")}</select><select data-draft-sort aria-label="Sort">${DRAFT_SORTS.map((sort) => `<option value="${sort}" ${sort === draftSort ? "selected" : ""}>${sort === "Default" ? "Card frame" : sort}</option>`).join("")}${modDeckSorts(draftSort, esc)}</select>${inlineQuickTypes ? quickTypes + deckBarInRow("draft", deckBarFiltered("draft") || draftFiltered()) : ""}${modDeckButtons(esc)}<button class="deck-deselect" data-do="deselect-all" aria-label="Deselect all" title="Deselect all" ${copy ? "disabled" : ""}>${deselectIcon}</button><span class="deck-traits-line">${draftTraitsMarkup(run)}</span></div>${notes ? `<div class="deck-notes">${notes}</div>` : ""}${bountyBanner(run)}${draftSplit ? `<div class="draft-card-scroll deck-split" ${splitStyle(draftSplit)}>${splitDeckPanes(run)}</div>` : `<div class="draft-card-scroll"><div class="cardgrid">${draftGridCards(run) || (extraView ? '<p class="muted">No Extra Deck cards yet. Fusion Monsters you get will appear here.</p>' : "")}</div></div>`}${modDeckSections("bottom", esc)}</div>`,
    `<span class="route-lp deck-lp" title="Life Points"><b>${Number(run.lp || 0).toLocaleString()}</b> LP</span>${rewardDeckReturn ? btn("Back to rewards", "reward-return") : run.stage === "shop" ? deckShopButton() : ""}`,
    "deck-rework" + (inlineQuickTypes ? " deck-bar-in-row" : ""),
  );
  const head = app.querySelector(".page>header");
  head
    .querySelector("h2")
    .insertAdjacentHTML(
      "afterend",
      `${inlineQuickTypes ? `<div class="deck-bar-clear">${deckBarClearSearch("draft")}</div>` : deckBarBoxes("draft") + deckBarClear("draft", deckBarFiltered("draft") || draftFiltered())}<div class="deck-bar-find">${deckBarSearch("draft")}<p class="draft-count">${draftCountMarkup(run, main)}</p></div><div class="draft-tabs deck-tab-steps" aria-hidden="true">${["All", "Monster", "Spell", "Trap", "Extra"].map((t) => `<button tabindex="-1" data-draft-tab="${t}" class="${draftTab === t ? "active" : ""}">${t === "Extra" ? "Extra Deck" : t}</button>`).join("")}${modDeckTabs(draftTab, esc).replaceAll("<button ", '<button tabindex="-1" ')}</div>`,
    );
  head.insertAdjacentHTML(
    "beforeend",
    `<button class="tag-choose-opponent draft-next deck-count-arrow${short ? " needs-fill" : ""}" data-do="${short ? "deck-fill" : "routes"}" ${!copy && main > deckMaximum(run, character()) ? "disabled" : ""} aria-label="${main}/${minimum}+ main deck cards — Next duel"><span><span class="tag-next-label"><strong>${main}/${minimum}+</strong></span></span></button>`,
  );
  markGoldenCards(app, run);
  deckReadyFeedback(app, main, minimum);
  checkDraftSplit();
  drawModDeckSections(app);
}
// Big collections draw in pages (deck-paging.js); the page count holds while the order does.
const draftPage = (run) => ({
  id: "solo-deck",
  deckTools: fixedDeck(run, character()) ? "" : deckPaneClear,
  key: JSON.stringify([
    draftTab,
    draftSort,
    draftDeck,
    deckSearches.draft || null,
    run.pool.length,
    stacksOn(),
    !!draftSplit,
  ]),
  after: () => markGoldenCards(app, run),
});
// The selection the grid was last laid out with. A tap redraws the stacks in place, like the plain grid and Tag (Nori,
// Discord 2026-11-20: with Deck first an emptied stack jumped away and the next quick tap added the card that slid under
// the finger). A full redraw (renderDraft: a tab, filter or sort change) lays the grid out again.
let draftLayout = null;
// Markup of the deck editor's card grid for the current page; keepLayout keeps the order while the player edits.
function draftGridCards(run, keepLayout = false) {
  if (!keepLayout || !draftLayout) draftLayout = [...run.selected];
  const order = draftOrder(run.pool, draftLayout),
    page = draftPage(run);
  if (!stacksOn())
    return pagedGrid(
      page.id,
      page.key,
      order,
      (i) => draftCard(run, i),
      page.after,
    );
  const stacks = groupStacks(order, run, run.selected, stackLimit(run, card)),
    locked = !!fixedDeck(run, character());
  return pagedGrid(
    page.id,
    page.key,
    stacks.order,
    (i) =>
      stackButton(draftCard(run, i), stacks.stack(i), {
        attr: "data-pick",
        locked,
      }),
    page.after,
  );
}
// A mod's Forbidden/Limited/Semi-Limited cards (deck-rules.json) wear the Ultimate Collector's limit icon.
const withBanMark = (html, run, id) => {
  const mark = run.deck_rules?.cards ? banMark(run, card(id)) : "";
  return mark ? html.replace(/(<button\b[^>]*>)/, `$1${mark}`) : html;
};
// One card tile of the deck editor: card button with its misprint flag, mark button and deck-count badges.
const draftCard = (run, i) =>
  withBanMark(
    markTile(
      deckCardMarkup(
        cardButton(
          run.pool[i],
          `data-pick="${i}"`,
          run.selected.includes(i),
          !!(run.card_mods && run.card_mods[i] !== undefined),
        ),
        card(run.pool[i]),
        run,
        i,
        content.artifactInfo,
      ),
      run,
      run.pool[i],
    ),
    run,
    run.pool[i],
  );
// Card marks (card-marks.js): the solo tap cycles the mark through the backend; Tag sends it to the host (tag-ui.js).
let markBusy = false;
// Tap on a card's mark button: cycles its Yes/No/neutral mark and stores it.
async function cycleMark(el) {
  if (markBusy || screen !== "draft" || !state.run) return;
  const id = Number(el.dataset.cardMark),
    next = nextMark(cardMark(state.run, id));
  markBusy = true;
  try {
    await command("mark", [id, next]);
    playUISound("deck-select");
    paintMarks(app, state.run, id);
    keepRunMark(state.run.character, id, next);
  } catch (e) {
    toast(e.message);
  } finally {
    markBusy = false;
  }
}
onMarkTap((el) => {
  if (screen === "draft") void cycleMark(el);
  else if (screen === "tag") void tagUI?.cycleMark(el);
});
// "★ All" (mark-all.js, user 2026-11-22): every card the editor shows, all pages. Deck editor: the run's marks, kept for the
// character too when its "Save marks from runs" switch is on. Character settings: the saved marks.
const shownDraftIds = () => {
  const run = state.run;
  return run
    ? [...new Set(draftOrder(run.pool, run.selected).map((i) => run.pool[i]))]
    : [];
};
// "★ All › Not in your deck" (nclanc on itch.io, Dec 22): the cards shown that the deck holds no copy of.
const outsideDraftIds = () => {
  const r = state.run;
  if (!r) return [];
  const inDeck = new Set((r.selected || []).map((i) => r.pool[i]));
  return shownDraftIds().filter((id) => !inDeck.has(id));
};
// Sets one mark on every card currently listed in the deck editor.
async function markShownDraft(mark, { outside = false } = {}) {
  const run = state.run,
    ids = outside ? outsideDraftIds() : shownDraftIds();
  if (!ids.length || markBusy) return;
  markBusy = true;
  try {
    await command("mark", [ids, mark]);
    playUISound("deck-select");
    if (
      Number.isInteger(run.character) &&
      keepsRunMarks(state.settings, run.character)
    ) {
      const key = marksKey(state.settings, run.character, run.variant || 0);
      for (const id of ids) setSavedMark(state.settings, key, id, mark);
      void saveCharacterSettings();
    }
    render();
  } catch (e) {
    toast(e.message);
  } finally {
    markBusy = false;
  }
}
// Same for the saved per-duelist marks editor.
function markShownSaved(mark) {
  if (!charEditor) return;
  const list = editorCards(
    marksSourceCards(charEditor.source),
    state.settings,
    charEditor.index,
    charEditor,
  );
  for (const cardInfo of list)
    setSavedMark(state.settings, charEditor.index, cardInfo.id, mark);
  playUISound("deck-select");
  fillMarksEditor();
  void saveCharacterSettings();
}
// "Mark all" buttons of the character marks editor.
document.addEventListener("click", (e) => {
  if (e.target.closest?.(".char-marks-editor .mark-all") && charEditor) {
    handleMarkAllClick(e, {
      count: () =>
        editorCards(
          marksSourceCards(charEditor.source),
          state.settings,
          charEditor.index,
          charEditor,
        ).length,
      apply: markShownSaved,
    });
    return;
  }
  if (screen === "draft" && e.target.closest?.(".mark-all")) {
    handleMarkAllClick(e, {
      count: () => shownDraftIds().length,
      outside: () => outsideDraftIds().length,
      apply: markShownDraft,
    });
    return;
  }
  closeMarkAllMenus(e);
});
// Wide screens (2026-11-06): when Auto would fit 18+ cards per row, the editor splits into a Deck pane (8 per row) and a
// Collection pane with everything else. A tap moves the card across; each pane keeps its own scroll.
let draftSplit = 0;
// Perf (Dec 20): every session's first deck editor drew twice, once unsplit and again split after checkDraftSplit
// measured. The last measured split is kept with the screen size and deck size settings it was measured under and used
// for the first draw when they match; checkDraftSplit still measures every time and redraws if the guess was wrong.
const DRAFT_SPLIT_GUESS = "ygo-draft-split-guess";
let draftSplitGuessed = false,
  draftSplitSaved = "";
const draftSplitKey = () => {
  const h = document.documentElement;
  return [
    innerWidth,
    innerHeight,
    devicePixelRatio,
    h.getAttribute("data-deck-columns"),
    h.getAttribute("data-deck-split"),
    h.style.cssText,
  ].join("|");
};
function guessDraftSplit() {
  if (draftSplitGuessed) return;
  draftSplitGuessed = true;
  try {
    const g = JSON.parse(localStorage.getItem(DRAFT_SPLIT_GUESS) || "null");
    if (g?.k === draftSplitKey()) draftSplit = +g.v || 0;
  } catch {}
}
// Splits the sorted pool into the "in deck" and "not in deck" panes of the split view.
function splitDeckPanes(run) {
  const inDeck = new Set(run.selected),
    order = draftSorted(run.pool, run.selected, true);
  const deckSide = order.filter((i) => inDeck.has(i)),
    rest = order.filter((i) => !inDeck.has(i));
  // Tells splitDeckMarkup which pool entries are Extra Deck cards.
  const isExtra = (i) => isExtraDeckCard(card(run.pool[i]));
  if (!stacksOn())
    return splitDeckMarkup(
      deckSide,
      rest,
      (i) => draftCard(run, i),
      draftTab === "Extra" ||
        soleFilter(deckSearches.draft?.frame) === "fusion",
      draftPage(run),
      null,
      isExtra,
    );
  // A stack keeps its place in each pane when one copy moves across (Discord Dec 20, Nori and Rhythm; steadyStackOrder).
  const a = groupStacks(
      steadyStackOrder(deckSide, order, run),
      run,
      run.selected,
      stackLimit(run, card),
    ),
    b = groupStacks(
      steadyStackOrder(rest, order, run),
      run,
      run.selected,
      stackLimit(run, card),
    );
  return splitDeckMarkup(
    a.order,
    b.order,
    (i) =>
      stackButton(draftCard(run, i), a.stack(i) || b.stack(i), {
        attr: "data-pick",
        pane: inDeck.has(i) ? "deck" : "collection",
      }),
    draftTab === "Extra" || soleFilter(deckSearches.draft?.frame) === "fusion",
    draftPage(run),
    splitCounts(deckSide, rest, isExtra),
    isExtra,
  );
}
// Measures how many card columns fit across the deck editor and redraws it when the split-view column count changes.
function checkDraftSplit() {
  if (screen !== "draft") {
    draftSplit = 0;
    return;
  }
  const host = app.querySelector(".draft-scroll"),
    area = app.querySelector(".draft-card-scroll");
  if (!state.settings.deckColumns)
    autoDeckColumns = autoColumnsAcross(host, area);
  const total = deckSplitColumns(host, area, autoDeckColumns);
  // The Collection row may wrap now that it holds the filter boxes (deck-bar-in-row): the Collection pane starts under it.
  const row =
    total && app.querySelector(".deck-bar-in-row .deck-sort-row.split");
  if (row) {
    const h = row.offsetHeight + "px";
    if (host.style.getPropertyValue("--sort-row-h") !== h)
      host.style.setProperty("--sort-row-h", h);
  }
  const guess = JSON.stringify({ k: draftSplitKey(), v: total });
  if (guess !== draftSplitSaved) {
    draftSplitSaved = guess;
    try {
      localStorage.setItem(DRAFT_SPLIT_GUESS, guess);
    } catch {}
  }
  if (total !== draftSplit) {
    draftSplit = total;
    renderDraft();
  }
}
let draftSplitTimer = 0;
// Re-checks the deck editor's split view when the window is resized (debounced with draftSplitTimer).
window.addEventListener(
  "resize",
  () => {
    clearTimeout(draftSplitTimer);
    draftSplitTimer = setTimeout(() => {
      if (screen === "draft") checkDraftSplit();
    }, 200);
  },
  { passive: true },
);
// scrolls: positions read by updateDraft before it wrote anything (perf, Dec 19): read after the counts and marks
// change, scrollTop restyled the whole editor once more on every tap.
function updateSplitPanes(run, scrolls) {
  const area = app.querySelector(".deck-split");
  if (!area) return;
  // Discord Dec 19 #17: shown pictures are kept, not reloaded (deck-paging.js redrawKeepingImages).
  scrolls ||= saveDeckScroll(area);
  redrawKeepingImages(area, splitDeckPanes(run));
  restoreDeckScroll(area, scrolls);
  markGoldenCards(app, run);
}

// Stacks (deck-stacks.js) change shape on every tap, so the grid is rebuilt; every scroll position is put back.
function updateStackedGrid(run) {
  const grid = app.querySelector(".draft-card-scroll .cardgrid"),
    scrollers = [...app.querySelectorAll(".draft-card-scroll,.draft-scroll")],
    tops = scrollers.map((scroller) => scroller.scrollTop);
  if (!grid) return;
  redrawKeepingImages(grid, draftGridCards(run, true));
  scrollers.forEach((scroller, index) => (scroller.scrollTop = tops[index]));
  markGoldenCards(app, run);
}
// Refreshes the deck editor in place after a change (counts, grid, split panes) without rebuilding the page.
function updateDraft() {
  if (screen !== "draft") return;
  const scrolls = draftSplit
    ? saveDeckScroll(app.querySelector(".deck-split"))
    : null;
  const run = state.run,
    main = mainDeckCount(run, card);
  const minimum = deckMinimum(run, character()),
    arrow = document.querySelector(".deck-count-arrow");
  if (arrow) {
    const fixed = fixedDeck(run, character()),
      short = !fixed && main < minimum;
    arrow.disabled = !fixed && main > deckMaximum(run, character());
    arrow.classList.toggle("needs-fill", short);
    arrow.dataset.do = short ? "deck-fill" : "routes";
    arrow.querySelector("strong").textContent = `${main}/${minimum}+`;
    arrow.setAttribute(
      "aria-label",
      `${main}/${minimum}+ main deck cards — Next duel`,
    );
    markGoldenCards(app, run);
    deckReadyFeedback(app, main, minimum);
  }
  paintDraftCounts(run, main);
  drawModDeckSections(app);
  if (draftSplit) return updateSplitPanes(run, scrolls);
  if (stacksOn()) return updateStackedGrid(run);
  document.querySelectorAll("[data-pick]").forEach((el) => {
    const active = run.selected.includes(+el.dataset.pick);
    el.classList.toggle("selected", active);
    el.setAttribute("aria-pressed", String(active));
  });
}

let draftTap = null,
  draftPointer = null;

// Button builder handed to the deck-slots window markup.
const deckSlotButton = (label, action, attrs = "") =>
  `<button data-do="${action}" ${attrs}>${label}</button>`;
// Markup of the saved-deck-slots window for the current run.
function deckSlotsWindow() {
  const run = state.run;
  return deckSlotsMarkup({
    run: run,
    pool: run.pool,
    selected: run.selected,
    lookup: card,
    image,
    action: deckSlotButton,
  });
}
// Waits until pending deck-editor taps and queued commands have all been applied.
async function settleDeckTaps() {
  flushDraftTap();
  if (deckTapsRun) await deckTapsRun;
  await commandQueue;
}
// Applies a tap that was held back to see whether it becomes a double tap.
function flushDraftTap() {
  if (!draftTap) return;
  const tap = draftTap;
  draftTap = null;
  clearTimeout(tap.timer);
  command("toggle", tap.index)
    .catch((e) => toast(e.message))
    .finally(updateDraft);
}

let lastTap = null;

// Double-click to play (Colonelwheel's UX mod, Discord Dec 17; user, Dec 19: "make the setting a toggle in gameplay"): with
// Settings › Gameplay › Double-Click to Play on, a double tap on your own card plays it instead of opening its details: a
// monster in hand is Normal Summoned (or Set when it can only be Set), a Spell/Trap in hand is Set, and a monster on your
// field attacks in the Battle Phase. Anything else (or the setting off) activates the card when it can be (quickActivate),
// else opens the card's details.
function quickPlay(key, code) {
  if (
    !state?.settings?.doubleClickPlay ||
    screen !== "duel" ||
    busy ||
    !engine?.pending
  )
    return false;
  const at =
    key[0] === "h"
      ? [0, L.HAND, +key.slice(1)]
      : key.slice(1).split(",").map(Number);
  if (at[0] !== 0) return false;
  const choices = legalCardActions(at[0], at[1], at[2], code),
    has = (action) => choices.find((a) => a.response.action === action);
  const choice =
    engine.pending.type === M.SELECT_BATTLECMD
      ? has(B.SELECT_BATTLE)
      : at[1] === L.HAND
        ? has(I.SELECT_SUMMON) ||
          has(I.SELECT_MONSTER_SET) ||
          has(I.SELECT_SPELL_SET)
        : null;
  if (!choice) return false;
  stageChoice(choice.response, choice.label, code, {
    controller: at[0],
    location: at[1],
    sequence: at[2],
  });
  return true;
}
// Double tap to activate (Dec 20): a quick double tap (both taps on the same card within DOUBLE_TAP_MS) on a card with
// exactly one effect that can be activated now does what its menu's Activate does; 2+ such effects open the effect
// chooser, as the menu's Activate would. It reuses legalCardActions/stageChoice, so it is the menu's own path. Cards with
// nothing to activate keep the double tap's old meaning (Double-Click to Play, else the card's window). With
// Double-Click to Play on, that setting's Summon/Set/attack still comes first. Taps further apart are single taps.
const DOUBLE_TAP_MS = 350;
function quickActivate(key, code) {
  if (screen !== "duel" || busy || !engine?.pending) return false;
  const at =
      key[0] === "h"
        ? [0, L.HAND, +key.slice(1)]
        : key.slice(1).split(",").map(Number),
    where = { controller: at[0], location: at[1], sequence: at[2] };
  const acts = legalCardActions(at[0], at[1], at[2], code).filter(
    isActivationChoice,
  );
  if (!acts.length) return false;
  if (acts.length > 1) {
    openEffectChooser(acts, code, where);
    return true;
  }
  stageChoice(acts[0].response, acts[0].label, code, where);
  return true;
}
// Detects a second tap on the same card within 350 ms and opens its inspection window instead.
function doubleTap(key, code) {
  const now = performance.now();
  if (
    lastTap &&
    lastTap.key === key &&
    lastTap.code === code &&
    now - lastTap.time < DOUBLE_TAP_MS
  ) {
    lastTap = null;
    removeActions();
    if (!quickPlay(key, code) && !quickActivate(key, code)) inspect(code);
    return true;
  }
  lastTap = { key, code, time: now };
  return false;
}

// The window blocks the page only when it is a real modal dialog. One marked open without being modal (seen on Android,
// Discord 2026-11-08) made every deck tap and inspect quietly do nothing until a restart; it is closed instead.
function modalBlocking() {
  if (!modal.open) return false;
  let shown = true;
  try {
    shown = modal.matches(":modal");
  } catch {}
  if (!shown) modal.close();
  return shown;
}
// Capture-phase check on every press: a #modal that is open but not really shown is closed (see modalBlocking).
document.addEventListener(
  "pointerdown",
  () => {
    if (modal.open) modalBlocking();
  },
  true,
);
// Deck taps (Nori, Discord 2026-11-20): each tap keeps what it meant when it was drawn (deck-stacks.js tapIntent) and is
// resolved against the deck when it runs, so a quick second − never puts a copy back. Taps made while one is saving go
// to the backend together as one toggle list, and the grid is redrawn once, when no tap is waiting; a lone tap is as fast as before.
let deckTaps = [],
  // Where the tapped cards were (card-flight.js), until the redraw that moves them.
  deckTapCards = [],
  deckTapsRun = null;
// Adds a deck-editor tap to the batch queue and starts runDeckTaps() if it is idle.
function queueDeckTap(el) {
  deckTaps.push(steadyTap(state.run, tapIntent(el)));
  const tapped = tappedCard(el, state.run?.pool[+el.dataset.pick]);
  if (tapped) deckTapCards.push(tapped);
  return (deckTapsRun ??= runDeckTaps().finally(() => {
    deckTapsRun = null;
    deckTapCards = [];
  }));
}
// Sends queued deck taps to the backend in batches so quick tapping stays smooth.
async function runDeckTaps() {
  let changed = false;
  while (deckTaps.length) {
    const taps = deckTaps.splice(0),
      run = state.run;
    if (screen !== "draft" || !run) break;
    const limit = tapLimit(run, card),
      { toggles, blocked } = applyTaps(
        run,
        run.selected,
        taps,
        taps.length > 1 ? limit : null,
      );
    if (blocked)
      toast(
        typeof limit === "function"
          ? "You have the most copies of that card your Deck rules allow."
          : copyLimitToast(run),
      );
    // A failed toggle can still have changed the deck (the save to the device failed after the backend step), so the grid
    // is redrawn from the deck as it is now; it used to stay as drawn and every later tap looked dead (Dartz report, Nov 24).
    const moved = new Set(toggles.map((index) => run.pool[index]));
    deckTapCards = deckTapCards.filter((tapped) => moved.has(tapped.code));
    if (toggles.length)
      try {
        await command("toggle", toggles.length > 1 ? toggles : toggles[0]);
        changed = true;
      } catch (e) {
        deckTaps.length = 0;
        toast(e.message);
        updateDraft();
      }
    if (changed && !deckTaps.length) {
      changed = false;
      updateDraft();
      flyAcross(
        deckTapCards.splice(0),
        app.querySelector(".deck-split"),
        state.run.pool,
      );
      playUISound("deck-select");
    }
  }
  deckTaps.length = 0;
}
// Entry point of a tap on a deck-editor card (ignored while a window is open).
function tapDraft(el) {
  if (modalBlocking() || screen !== "draft") return;
  void queueDeckTap(el);
}

// Cancels the long-press timer of a deck-editor card.
function cancelDraftHold() {
  if (draftPointer) {
    clearTimeout(draftPointer.timer);
    draftPointer.cancel = true;
  }
}

// Deck editor card press: starts the long-press timer that opens the card's inspection window.
document.addEventListener("pointerdown", (e) => {
  const el = e.target.closest("[data-pick]");
  if (!el || e.button !== 0) return;
  cancelDraftHold();
  const pointer = (draftPointer = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    el,
    cancel: false,
    held: false,
  });
  pointer.timer = setTimeout(() => {
    if (
      draftPointer !== pointer ||
      pointer.cancel ||
      !el.isConnected ||
      modalBlocking()
    )
      return;
    pointer.held = true;
    inspect(state.run.pool[+el.dataset.pick], +el.dataset.pick);
  }, 500);
});

// Moving more than 10 px cancels the long press.
document.addEventListener(
  "pointermove",
  (e) => {
    if (
      draftPointer?.id === e.pointerId &&
      Math.hypot(e.clientX - draftPointer.x, e.clientY - draftPointer.y) > 10
    )
      cancelDraftHold();
  },
  { passive: true },
);

// Only scrolling the pressed card's own list (or the page) cancels the tap or hold; any other scroller on the page
// used to cancel every tap, so cards could neither be added nor inspected (user, Discord 2026-11-08).
document.addEventListener(
  "scroll",
  (e) => {
    if (
      draftPointer &&
      (e.target === document || e.target.contains?.(draftPointer.el))
    )
      cancelDraftHold();
  },
  { capture: true, passive: true },
);

// Pointer cancel stops the deck editor press; a release counts as a tap on the card unless it was held, moved or cancelled.
document.addEventListener("pointercancel", cancelDraftHold);

document.addEventListener("pointerup", (e) => {
  if (draftPointer?.id !== e.pointerId) return;
  const pointer = draftPointer;
  clearTimeout(pointer.timer);
  draftPointer = null;
  if (
    !pointer.cancel &&
    !pointer.held &&
    pointer.el === e.target.closest("[data-pick]")
  )
    tapDraft(pointer.el);
});

// Discord Dec 19 #6 (Chinopa, phone: holding cards stopped opening them): as in the shop (shop-gestures.js, flag Dec 10),
// a phone whose own touch-and-hold is quicker than our 500 ms (Android 12+: 400 ms) sends contextmenu and then
// pointercancel, which cancelled the hold. A still finger's native long press on the pressed card is the hold itself.
document.addEventListener(
  "contextmenu",
  (e) => {
    const el = e.target.closest("[data-pick]"),
      p = draftPointer;
    if (!el || !p || p.el !== el || p.cancel || p.held) return;
    e.preventDefault();
    if (modalBlocking() || !el.isConnected) return;
    clearTimeout(p.timer);
    p.held = true;
    inspect(state.run.pool[+el.dataset.pick], +el.dataset.pick);
  },
  true,
);
// Right-click on a deck editor card opens its inspection window.
document.addEventListener("contextmenu", (e) => {
  const el = e.target.closest("[data-pick]");
  if (!el) return;
  e.preventDefault();
  if (
    e.button !== 2 ||
    e.pointerType === "touch" ||
    modalBlocking() ||
    screen !== "draft"
  )
    return;
  cancelDraftHold();
  draftPointer = null;
  inspect(state.run.pool[+el.dataset.pick], +el.dataset.pick);
});

// Stops the browser's native drag of card images.
document.addEventListener("dragstart", (e) => {
  if (e.target.closest(".cardbtn")) e.preventDefault();
});

const seenBossReveals = new Set();

// The next duel's backdrop and the opponent's card art load while the player is still choosing or watching the reel
// (2026-11-03). Each backdrop is one small file kept in background-assets' cache; nothing loads with simple backgrounds.
function warmOpponents(ids) {
  if (
    state.settings.simpleBackgrounds ||
    state.settings.performanceMode ||
    compatibilityEnabled()
  )
    return;
  for (const id of new Set(ids))
    if (content.characters[id])
      preloadBackground(
        backgroundSpec(opponentScene(content.characters[id].name)),
      ).catch(() => {});
}
const warmedArt = new Set();
// Preloads card pictures for the given ids (at most 400 distinct ids per session) so the next screen shows them at once.
function warmDeckArt(ids) {
  for (const id of new Set(ids)) {
    if (warmedArt.has(id) || warmedArt.size > 400) continue;
    warmedArt.add(id);
    const img = new Image();
    img.decoding = "async";
    img.src = image(id);
  }
}

// Draws the route choice screen: the next opponents (every third duel is a boss) with their curses and rewards.
function renderRoutes() {
  const run = state.run,
    boss = isBossRound(run);
  warmOpponents(run.routes || []);
  const key = JSON.stringify([
    run.started_at,
    run.character,
    run.loop,
    run.round,
    run.boss_rerolls || 0,
    run.routes,
  ]);
  shell(
    `Loop ${(run.loop || 0) + 1} · Duel ${run.round + 1} / ${runLength(run)}${duelName(run) ? ` · ${esc(duelName(run))}` : ""}${boss ? '<span class="header-extra"> — BOSS ENCOUNTER</span>' : ""}`,
    `${boss ? bossBanner(run) : ""}<div class="routes">${run.routes.map((i) => encounterCard(content, run, i, { button: btn, curseIcons })).join("")}</div>${boss ? bossControls(run) : ""}`,
    `<span class="route-stats"><span class="route-lp"><b>${Number(run.lp || 0).toLocaleString()}</b> LP</span>${!boss ? `<span class="route-coins"><img src="assets/ui/coins.png" alt="Coins"><b>${coinLabel(run.gold)}</b></span>` : ""}</span>${run.stage === "shop" && shopOpen(run) ? btn("Back to shop", "shop", "", "route-shop-back") : ""}${deckIconButton(run)}`,
    `route-page${boss ? " boss" : ""}`,
  );
  if (hasRouteAddons()) drawRouteAddons(app.querySelector(".route-page"));
  mountRunStrip();
  if (boss && !seenBossReveals.has(key)) {
    seenBossReveals.add(key);
    if (seenBossReveals.size > 64)
      seenBossReveals.delete(seenBossReveals.values().next().value);
    busy = true;
    playEncounterReveal({
      run: run,
      voice: juice.bossNameVoice,
      content,
      collectors: run.fallen_routes,
      opponents: run.routes,
      ...(spinOff() ? { reduced: true } : {}),
      sound: duelSound,
      tickSound: slotTickSound,
      stopTick: () => slotTick.pause(),
      active: () => screen === "routes",
    }).finally(() => (busy = false));
  }
  // First-visit tour of this screen (user, Dec 23), after any boss reveal and with no dialog open.
  setTimeout(() => {
    if (screen === "routes" && state.run)
      routesTourAfterRender(
        modal.open || busy || !!document.querySelector(".encounter-cinematic"),
      );
  });
}

// A relic chip's details on the opponent screen: the tap window and, with a mouse, the hover card (user, Dec 23).
function routeRelicDetail(id) {
  const r = content?.artifacts?.[id],
    info = content?.artifactInfo?.[id];
  if (!r) return "";
  // Run History shows relics of finished runs: no price, and no count of the pieces the current run owns.
  const current = screen !== "collection",
    cost = current && state?.run ? shopRelicPrice(content, state.run, id) : 0;
  return `<div class="route-relic-detail">${relicArtwork(relicImage(info?.art))}${cost ? `<span class="relic-card-price">${priceMarkup(state.run, cost)}</span>` : ""}<p>${esc(r[2])}</p>${current ? fusionHint(content, id) : ""}</div>`;
}
// var: render() can run before this line on start.
var routeRelicHover = installRouteRelicHover({
  active: () => !modal.open && !busy,
  piece: (id) =>
    `<h3>${esc(content.artifacts[id]?.[0])}</h3><p>${esc(content.artifacts[id]?.[2])}</p>`,
  feat: (label) => {
    const hint = content.secretCoinRules?.find((x) => x.label === label)?.hint;
    return hint ? `<h3>${esc(label)}</h3><p>${esc(hint)}</p>` : "";
  },
  detail: (id) =>
    content?.artifacts?.[id]
      ? `<h3>${esc(content.artifacts[id][0])}</h3>${routeRelicDetail(id)}`
      : "",
  pack: routePackDetail,
});
// Dec 24: a GUARANTEED PACK's hover card on the opponent screen: picture, card count, description and counts, then its
// rarest cards (lazy pictures). Built from content only; the odds window still opens on a click.
function routePackDetail(pid) {
  const pack = packInfo(pid);
  if (!pack) return "";
  const size = new Set([...(pack.common || []), ...(pack.rare || [])]).size,
    top = rarestPackCards(pack, 8);
  return `<h3>${esc(pack.name)}</h3><div class="route-pack-detail"><img class="route-pack-art" src="assets/packs/${esc(pid)}.jpg" alt=""><div><small data-no-i18n>${esc(translateWith("{0} cards", size))}</small><p class="pack-details" data-no-i18n>${packDetailsHtml(packTermCounts(content, pid), packDescription(pack))}</p></div></div>${top.length ? `<div class="route-pack-cards">${top.map((id) => `<img src="${image(id)}" alt="" loading="lazy" decoding="async">`).join("")}</div>` : ""}`;
}

let shopSelection = new Set(),
  shopInventoryKey = null;

// Current LP and coins on the shadow relic screen: Zombie's Bargain, Blood Toll and friends depend on them (Discord, 2026-11-16).
const cursedStanding = (run) =>
  `${Number(run?.lp || 0).toLocaleString()} LP · ${Number(run?.gold || 0).toLocaleString()} coins`;
// The VICTORIES strip shows which battle this is (Discord, Septarium, 2026-11-21), as on the opponent and shop screens.
function renderCursedRelics() {
  const offer = state.run.cursed_offer;
  app.innerHTML = `<section class="cursed-reward"><nav class="cursed-reward-topbar" aria-label="Run tools">${deckListIconButton(state.run)}${btn(relicEyeIcon, "relic-ledger", 'aria-label="Relics" title="Relics"', "navigation-icon-button")}</nav><header><small>BOSS DEFEATED</small>${offer.picked ? "<h1>" + (offer.picked.length > 1 ? "Choose a third shadow relic" : "Choose a second shadow relic") + "</h1><p>" + (state.run.artifacts?.includes("bottomless_purse") ? "Bottomless Purse: choose 1 more, or skip it." : "Champion Trophy: choose 1 more, or skip it.") + "</p>" : state.run.easy ? "<h1>Choose a shadow relic</h1><p>Choose 1, or skip it. Its benefit and drawback last for this run.</p>" : "<h1>Choose a shadow relic</h1><p>Choose 1. Its benefit and drawback last for this run.</p>"}<p class="cursed-standing">${cursedStanding(state.run)}</p></header><div class="cursed-options">${offer.options
    .map((key) => {
      const [name, , text] = content.artifacts[key];
      return `<article><h2>${esc(name)}</h2>${relicArtwork(relicImage(content.artifactInfo[key].art))}${cursedMarkup(key, text, content.artifactInfo[key]?.parts)}${fusionHint(content, key)}${btn("Choose relic", "cursed-choose", `data-relic="${esc(key)}"`, "primary")}</article>`;
    })
    .join(
      "",
    )}</div><footer>${btn("Reroll · Rerolls: " + offer.rerolls_left, "cursed-reroll", offer.rerolls_left ? "" : "disabled")}${offer.picked ? btn(offer.picked.length > 1 ? "Skip third relic" : "Skip second relic", "cursed-skip") : canSkipShadow(state.run, content) ? btn("Skip shadow relic", "cursed-skip") : ""}</footer></section>`;
  mountRunProgress(app.querySelector(".cursed-reward"), state.run, {
    content,
    dialog,
  });
}

// A small count of copies already in your card pool, so a fourth copy is not bought by mistake.

// Relic fusions (relic_fusions.py): each plays once, right after whatever completed its set.
// Remembered on this device too, so reopening the shop after a reload does not replay a reveal.
const seenFusions = new Set(
  (() => {
    try {
      return JSON.parse(localStorage.getItem("ygo-fusions-seen") || "[]");
    } catch {
      return [];
    }
  })(),
);
// Plays the fusion reveal for each fusion event of this run not yet seen on this device, then redraws the shop.
async function showRelicFusions() {
  const run = state.run,
    fresh = (run?.fusion_events || []).filter((fusion, i) => {
      const key = [run.started_at, run.loop, run.round, i, fusion.relic].join(
        ":",
      );
      if (seenFusions.has(key) || !content.artifacts[fusion.relic])
        return false;
      seenFusions.add(key);
      return true;
    });
  if (fresh.length)
    try {
      localStorage.setItem(
        "ygo-fusions-seen",
        JSON.stringify([...seenFusions].slice(-40)),
      );
    } catch {}
  for (const fusion of fresh) {
    // Name, picture and text of a relic for the animation.
    const relic = (id) => ({
      name: content.artifacts[id][0],
      img: relicImage(content.artifactInfo[id].art),
      text: content.artifacts[id][2],
    });
    await playRelicFusion({
      pieces: fusion.pieces
        .filter((piece) => content.artifacts[piece])
        .map(relic),
      result: relic(fusion.relic),
      sound: playUISound,
    });
  }
  if (fresh.length && screen === "shop") renderShop();
}

// A fusion that completes during another action (a reward relic, Jar of Greed, Tag) used to wait for a later shop
// redraw; now it plays as soon as that action finishes (2026-11-05). One short timer, only while a reveal is pending.
let fusionRevealTimer = 0;
// Schedules showRelicFusions for when the shop is idle (no command running, no window open).
function queueFusionReveal() {
  if (fusionRevealTimer) return;
  // Retries every 120 ms while a command runs or a window is open; drops out if the shop was left.
  const attempt = () => {
    fusionRevealTimer = 0;
    if (screen !== "shop" || !state.run?.fusion_events?.length) return;
    if (busy || modal.open) {
      fusionRevealTimer = setTimeout(attempt, 120);
      return;
    }
    busy = true;
    showRelicFusions().finally(() => (busy = false));
  };
  fusionRevealTimer = setTimeout(attempt, 0);
}
// Cursed Restock: one purchase per stock. The server sets restock_bought after it (approved_relics.restock_locked).
const restockOne = (run) =>
  (run?.artifacts || []).includes("cursed_cursed_restock") ||
  run?.mirror_copy === "cursed_cursed_restock";
// True when Cursed Restock blocks item x: this stock's one purchase is made (sold or free items are left alone).
const restockLocked = (run, x) =>
  !!run?.restock_bought && restockOne(run) && !x.sold && !x.greed;
let shopDrawing = false;
// Asks the card drawer to prepare the single cards in the shop's stock (random cards) before they show.
function drawShopStock() {
  const ids = (state.run?.shop || [])
    .filter((x) => x.kind === "single")
    .flatMap((x) => x.bundle || [x.id]);
  if (shopDrawing || !needsDrawing(ids)) return;
  shopDrawing = true;
  hatLoading(drawRandomCards(ids)).then(() => {
    shopDrawing = false;
    if (screen === "shop") render();
  });
}
// A run timeline's duel with "shop": false (run_timeline.shop_open): no shop before it, only the deck and the next duel.
function renderClosedShop(r) {
  const name = duelName(r);
  shell(
    `Loop ${(r.loop || 0) + 1} · Duel ${(r.round || 0) + 1} / ${runLength(r)}`,
    `<div class="closed-shop"><h3>${esc(name || "No shop on this stretch")}</h3><p class="muted">There is no shop before this duel. Check your deck, then choose your opponent.</p></div>`,
    `${deckIconButton(r)}<button class="shop-next" data-do="routes" aria-label="Next Duel!" title="Next Duel!">Next Duel!</button>`,
    "shop-page closed-shop-page",
  );
  mountRunStrip();
  leaveClosedShop(r);
}
// No shop before this duel (run timelines): once the rewards, the timeline's stops and their windows are done, the player
// goes on to the opponent screen by themself. One wait per duel, however often the page is drawn.
let closedShopWait = "";
function leaveClosedShop(r) {
  const key = `${r.started_at}:${r.loop || 0}:${r.round}`;
  if (r.reward_slots?.pending || closedShopWait === key) return;
  closedShopWait = key;
  afterTimelineStops(() => {
    closedShopWait = "";
    const s = state.run;
    if (
      screen === "shop" &&
      s &&
      `${s.started_at}:${s.loop || 0}:${s.round}` === key &&
      s.stage === "shop" &&
      !shopOpen(s) &&
      !s.reward_slots?.pending &&
      !s.relic_offer?.options &&
      !s.free_packs?.length &&
      !modal.open
    )
      go("routes");
  });
}
// Draws the shop screen: stock, prices, rerolls, relics, the shopkeeper and the player's coins.
function renderShop() {
  drawShopStock();
  wakeActGlowBlink(); // the Ultra products' glow

  if (state.run?.free_packs?.length && !modal.open)
    setTimeout(() => {
      if (screen === "shop" && !modal.open) void showFreePacks();
    });
  fitButtonLabels(app);
  shopkeeperTaps = 0;
  loadActiveFavourites();
  resetShopkeeperRightClicks();
  const run = state.run,
    fixed = !!(character().copycat || character().engine_deck);
  announceShopUltra(
    fixed
      ? { ...run, shop: run.shop.filter((x) => x.kind === "artifact") }
      : run,
    content.cards,
  );
  if (run.cursed_offer) {
    closeShopTour();
    return renderCursedRelics();
  }
  if (!shopOpen(run)) {
    closeShopTour();
    return renderClosedShop(run);
  }
  if (run.fusion_events?.length) queueFusionReveal();
  setTimeout(() => {
    if (screen === "shop" && !state.run?.cursed_offer)
      shopTourAfterRender(modal.open || !!state.run?.free_packs?.length);
  });
  const key = JSON.stringify([
    run.started_at,
    run.round,
    run.shop.map((x) => [x.kind, x.id, x.price]),
  ]);
  if (key !== shopInventoryKey) {
    shopSelection.clear();
    shopInventoryKey = key;
    banishArmed = null;
  }
  for (const i of shopSelection)
    if (
      !run.shop[i] ||
      run.shop[i].sold ||
      (fixed && run.shop[i].kind !== "artifact")
    )
      shopSelection.delete(i);
  const owned = new Map();
  for (const id of run.pool || []) owned.set(id, (owned.get(id) || 0) + 1);
  const copyLimit = run.artifacts.includes("broken_limiter") ? 0 : 3;
  // Markup of shop item x at stock index i (single card, deck, pack or relic) with its price and selection.
  const product = (x, i) => {
    let name,
      img,
      description = "";
    if (x.kind === "single") {
      name = card(x.id).name;
      img = image(x.id);
    } else if (x.kind === "deck") {
      name = x.name + " · Adds to collection";
      img = "assets/decks/" + x.art + ".jpg";
    } else if (x.kind === "pack") {
      name = packInfo(x.id).name;
      img = "assets/packs/" + x.id + ".jpg";
    } else if (x.kind === "mod") {
      ({ name, img, description } = modShopItem(x));
    } else {
      const a = content.artifacts[x.id];
      name = a[0];
      description = a[2];
      img = relicImage(content.artifactInfo[x.id].art);
    }
    return `<div class="shop-product ${x.sold || restockLocked(run, x) ? "sold" : ""} ${!x.sold && !restockLocked(run, x) && !canPay(run, x.price) ? "fx-cant-afford" : ""} ${shopSelection.has(i) ? "chosen" : ""} ${isShopUltra(x, content.cards) ? "shop-ultra" : ""}${x.kind === "pack" && isFavouritePack(x.id) ? " favourite-pack" : ""}${x.kind === "deck" ? " shop-deck" : ""}${relicLockClass(run, x)}${banishArmed === i && x.kind === "artifact" && !x.sold ? " banish-armed" : ""}">${x.kind === "pack" ? packStar(x.id, name, "shop-pack-fav") + packStarBadge(x.id) : ""}<div class="product-art" data-shop-item="${i}">${relicLockButton(run, x, i)}${relicBanishButton(x, i, banishArmed === i, priceMarkup(run, relicBanishPrice(run)), canPay(run, relicBanishPrice(run)))}${x.kind === "artifact" ? relicArtwork(img, `data-do="item-info" data-index="${i}"`) : `<img ${x.kind === "single" ? `data-inspect="${x.id}"` : x.kind === "artifact" || x.kind === "deck" || x.kind === "pack" || x.kind === "mod" ? `data-do="item-info" data-index="${i}"` : ""} src="${img}">`}<span class="price-badge">${x.sold ? "SOLD" : restockLocked(run, x) ? "LOCKED" : priceMarkup(run, x.price)}</span>${xrayButton(run, x, i)}${x.kind === "single" && owned.get(x.id) ? ownedBadge(owned.get(x.id), copyLimit) : ""}<button class="purchase-check" role="checkbox" aria-checked="${shopSelection.has(i)}" aria-label="Select ${esc(name)}" data-do="select-purchase" data-index="${i}" ${x.sold || restockLocked(run, x) || ((character().copycat || character().engine_deck) && x.kind !== "artifact") ? "disabled" : ""}><span class="purchase-tick" aria-hidden="true"></span></button></div>${x.kind === "artifact" || x.kind === "mod" ? `<small>${esc(name)}</small>` : ""}</div>`;
  };

  shell(
    "",
    `<div class="shop-layout">${
      fixed
        ? ""
        : `<div class="shop-stock"><h3>${esc((run.shop_general ?? run.shop_rerolls > 0) ? "General stock" : run.shop_reward?.label || "Featured stock")}</h3><div class="shelf singles-featured">${run.shop
            .map((x, i) => ({ x, i }))
            .filter(({ x }) => x.kind === "single")
            .slice(0, 5)
            .map(({ x, i }) => product(x, i))
            .join(
              "",
            )}</div><h3 class="general-stock-heading">General stock</h3><div class="shelf singles-general" style="--single-columns:${Math.max(1, run.shop.filter((x) => x.kind === "single").length - 5)}">${run.shop
            .map((x, i) => ({ x, i }))
            .filter(({ x }) => x.kind === "single")
            .slice(5)
            .map(({ x, i }) => product(x, i))
            .join(
              "",
            )}</div><h3 class="booster-heading">Booster packs${favouritesInStock(run.shop.filter((x) => x.kind === "pack" && !x.sold && isFavouritePack(x.id)).length)}${favouritesClear()}</h3><div class="packs" style="--pack-columns:${run.shop.filter((x) => ["pack", "deck"].includes(x.kind)).length}">${favouritesFirst(
            run.shop
              .map((x, i) => ({ x, i }))
              .filter(({ x }) => ["pack", "deck"].includes(x.kind)),
            ({ x }) => (x.kind === "pack" ? x.id : ""),
          )
            .map(({ x, i }) => product(x, i))
            .join("")}</div></div>`
    }<aside><div class="shop-counter"><button class="keeper secret-shopkeeper" data-do="shopkeeper-secret" aria-label="Shopkeeper"><img src="assets/shopkeeper.png" alt="Shopkeeper">${run.challenge_level === -1 ? "" : '<span class="keeper-hit" data-do="shopkeeper-secret" aria-hidden="true"></span>'}</button><div class="shop-balance" aria-label="${coinLabel(run.gold)} gold"><img src="assets/ui/coins.png" alt=""><strong>${coinLabel(run.gold)}</strong></div><button class="primary shop-buy" data-do="buy-selected" ${
      shopSelection.size &&
      canPay(
        run,
        [...shopSelection].reduce(
          (total, i) => total + (run.shop[i]?.price || 0),
          0,
        ),
      )
        ? ""
        : "disabled"
    }><b>BUY</b><span>${currencyIcon(run)}<strong>${payCost(
      run,
      [...shopSelection].reduce(
        (total, i) => total + (run.shop[i]?.sold ? 0 : run.shop[i]?.price || 0),
        0,
      ),
    )}</strong></span></button>${fixed ? "" : lookupButton("shop-lookup")}<button class="shop-reroll-counter" title="Rerolls the entire shop" aria-label="Reroll entire shop for ${payCost(run, shopRerollPrice(run))} ${lpPay(run) ? "LP" : "coins"}" data-do="shop-reroll" ${!canPay(run, shopRerollPrice(run)) || (fixed && run.challenge_level === -1) ? "disabled" : ""}><b>REROLL</b><span>${currencyIcon(run)}<strong>${payCost(run, shopRerollPrice(run))}</strong></span></button>${deckButtonLabel(run) ? `<button class="shop-edit-deck" data-do="draft"><span>${deckButtonLabel(run)}</span></button>` : ""}<button class="shop-next" data-do="routes" aria-label="Next Duel!" title="Next Duel!">${swordsIcon("shop-next-swords")}</button></div>${fixedDeck(run, character()) ? bountyBanner(run) : "" /* no deck editor to show it in (user, 2026-11-08) */}${run.challenge_level === -1 ? "" : `<h3>${run.challenge_level === -1 ? "LVL -1 · Relics disabled" : "Relics"} ${character().copycat || character().engine_deck ? "— relics only" : ""}</h3><div class="relics">${run.shop.map((x, i) => (x.kind === "artifact" ? product(x, i) : "")).join("")}</div>`}${run.shop.some((x) => x.kind === "mod") ? `<h3 class="mod-shop-heading">Specials</h3><div class="relics mod-shop-items">${run.shop.map((x, i) => (x.kind === "mod" ? product(x, i) : "")).join("")}</div>` : ""}<div class="shop-reference-buttons">${btn("?", "shop-tour", 'aria-label="Shop tour" title="Shop tour"', "shop-tour-button")}${btn("Coin scorecard", "scorecard")}${btn("Relics", "relic-ledger")}${run.loop > 0 && !restockOne(run) && !character().copycat && !character().engine_deck ? `<button class="shop-buy-all" data-do="buy-all-stock" title="Buy every card, pack and deck you can afford" aria-label="Buy every card, pack and deck you can afford">Buy all</button>` : ""}<button class="shop-reroll-landscape" title="Rerolls the entire shop" aria-label="Reroll entire shop for ${payCost(run, shopRerollPrice(run))} ${lpPay(run) ? "LP" : "coins"}" data-do="shop-reroll" ${!canPay(run, shopRerollPrice(run)) || (fixed && run.challenge_level === -1) ? "disabled" : ""}><b>REROLL</b><span>${currencyIcon(run)}<strong>${payCost(run, shopRerollPrice(run))}</strong></span></button></div></aside></div>`,
    `<span class="shop-header-lp">${run.lp.toLocaleString()} LP</span>`,
    "shop shop-compact" +
      (character().copycat || character().engine_deck
        ? " relic-only-shop"
        : "") +
      (fixed && deckButtonLabel(run) ? " deck-editing-shop" : "") +
      (run.challenge_level === -1 ? " relicless-shop" : ""),
  );
  mountRunStrip();
  requestAnimationFrame(positionShopkeeper);
  polishShop(app, JSON.stringify([run.started_at, run.character]), run.gold);
  const visit = JSON.stringify([run.started_at, run.loop, run.round]);
  if (visit !== shopVisitKey && !run.reward_slots?.pending) {
    shopVisitKey = visit;
    keeperTalk.say(fixed && run.challenge_level === -1 ? "empty" : "welcome");
  }
  decorateShop(app, run, content);
}

// Ticking an item (shop stutter on Android, 2026-12-09): only the ticks and the BUY button change, in place. Redrawing
// the whole shop for each tick restyled, laid out and repainted every item and image (about 0.6 s of work at 6x CPU).
// False when the shop on screen is not the one to update; the caller then redraws it.
function syncShopSelection() {
  const run = state.run,
    root =
      screen === "shop" && !run?.cursed_offer
        ? app.querySelector(".page.shop-compact")
        : null,
    buy = root?.querySelector(".shop-buy");
  if (!buy) return false;
  for (const art of root.querySelectorAll(".product-art[data-shop-item]")) {
    const i = +art.dataset.shopItem,
      selectedNow = shopSelection.has(i);
    art.closest(".shop-product")?.classList.toggle("chosen", selectedNow);
    art
      .querySelector(".purchase-check")
      ?.setAttribute("aria-checked", String(selectedNow));
  }
  const picked = [...shopSelection];
  buy.disabled = !(
    picked.length &&
    canPay(
      run,
      picked.reduce((total, i) => total + (run.shop[i]?.price || 0), 0),
    )
  );
  const cost = buy.querySelector(":scope>span>strong"),
    text = String(
      payCost(
        run,
        picked.reduce(
          (total, i) =>
            total + (run.shop[i]?.sold ? 0 : run.shop[i]?.price || 0),
          0,
        ),
      ),
    );
  if (cost && cost.textContent !== text) cost.textContent = text;
  return true;
}
// Blood Toll (shadow relic): purchases cost 10 LP per coin instead of coins (payment.py), keeping 1 LP.
const lpPay = (run) =>
    !!run?.artifacts?.includes("cursed_blood_toll") &&
    run.history_mode !== "tag",
  payCost = (run, cost) => (lpPay(run) ? cost * LP_PER_GOLD : cost),
  canPay = (run, cost) =>
    cost <= 0 ||
    (lpPay(run) ? run.lp - cost * LP_PER_GOLD >= 1 : run.gold >= cost);
// Blood Toll prices show the curses' LP-down icon where coins would be (2026-11-03).
const LP_ICON =
  '<img class="price-lp" src="assets/icons/yugipedia/genres-reduce-life-points.png" alt="LP">';
// Icon of the run's shop currency (coins or the LP icon).
const currencyIcon = (run) =>
    lpPay(run) ? LP_ICON : '<img src="assets/ui/coins.png" alt="Gold">',
  priceMarkup = (run, cost) =>
    lpPay(run)
      ? `<span>${cost * LP_PER_GOLD}</span>${LP_ICON}`
      : `<span>${cost}</span><img class="price-coin" src="assets/ui/coins.png" alt="gold">`;

let collectionFavouritePacks = false,
  collectionPackCards = "";
const COLLECTION_TABS = [
  ["cards", "Cards"],
  ["packs", "Packs"],
  ["relics", "Relics"],
  ["decks", "My decks"],
  ["history", "Run History"],
  ["replays", "Replays"],
  ["collectors", "Ultimate Collectors"],
  ["achievements", "Achievements"],
];
// Stats have their own main-menu entry (2026-11-04), separate from the Collection.
const STATS_TABS = [
  ["personal", "Device Stats"],
  ["global", "Global Stats"],
  ["characters", "Character Stats"],
  ["cpu", "CPU Stats"],
  ["draft", "Draft Stats"],
];
let statsKind = "personal";
// Tab bar of the Statistics screens (global, characters, CPU, personal ...).
function statsNavigation(active) {
  return `<div class="collection-nav">${STATS_TABS.map(([kind, label]) => btn(label, "stats-kind", `data-kind="${kind}"`, kind === active ? "primary" : "")).join("")}</div>`;
}
// Draws the Statistics screen for the tab chosen in statsKind.
function renderStats() {
  return statsKind === "global"
    ? renderGlobalStats()
    : statsKind === "characters"
      ? renderCharacterStats()
      : statsKind === "cpu"
        ? renderCpuStats()
        : statsKind === "draft"
          ? renderDraftStats()
          : renderPersonalStats();
}

// Tab bar of the Collection screens.
function collectionNavigation(active) {
  return `<div class="collection-nav collection-tabs">${COLLECTION_TABS.map(([kind, label]) => btn(label, "collection-kind", `data-kind="${kind}"`, kind === active ? "primary" : "")).join("")}</div>`;
}

// Achievements sort (user, 2026-11-14): kept per device; sorts within each group.
const ACHIEVEMENT_SORTS = [
  "Default",
  "Closest to completion",
  "Completed first",
  "In progress first",
  "Name",
];
// The achievement list's sort order, kept in localStorage 'ygo-achievement-sort' (save data: keep the key).
let achievementSort = (() => {
  try {
    const saved = localStorage.getItem("ygo-achievement-sort");
    return ACHIEVEMENT_SORTS.includes(saved) ? saved : "Default";
  } catch {
    return "Default";
  }
})();
// Sorts achievement rows by the chosen order (e.g. closest to completion first).
function sortAchievements(rows) {
  // An achievement's progress from 0 to 1 (1 once done).
  const share = (a) =>
    a.done ? 1 : Math.min(a.value, a.target) / Math.max(1, a.target);
  const sorters = {
    "Closest to completion": (a, b) => a.done - b.done || share(b) - share(a),
    "Completed first": (a, b) => b.done - a.done,
    "In progress first": (a, b) => a.done - b.done,
    Name: (a, b) => String(a.name).localeCompare(String(b.name)),
  }[achievementSort];
  return sorters
    ? rows
        .map((a, i) => [a, i])
        .sort((x, y) => sorters(x[0], y[0]) || x[1] - y[1])
        .map((x) => x[0])
    : rows;
}
// Achievement sort drop-down: stored in localStorage 'ygo-achievement-sort'.
document.addEventListener("change", (e) => {
  if (!e.target.matches("[data-achievement-sort]")) return;
  achievementSort = e.target.value;
  try {
    localStorage.setItem("ygo-achievement-sort", achievementSort);
  } catch {}
  renderAchievements();
});
// The controller's button guide can cover card text in a duel (Discord, 2026-11-15); this device remembers the choice.
const PAD_LEGEND_KEY = "ygo-pad-legend";
// Whether the gamepad button legend is shown (localStorage PAD_LEGEND_KEY; anything but '0' means on).
function padLegendOn() {
  try {
    return localStorage.getItem(PAD_LEGEND_KEY) !== "0";
  } catch {
    return true;
  }
}
// Controller legend checkbox (localStorage PAD_LEGEND_KEY).
document.addEventListener("change", (e) => {
  if (!e.target.matches("input[data-pad-legend]")) return;
  try {
    localStorage.setItem(PAD_LEGEND_KEY, e.target.checked ? "1" : "0");
  } catch {}
});
// Controller Input (Valin_Lenoir, Discord 2026-11-28): off ignores every gamepad, for PCs where a pad or driver sends stray input.
// Per device, like the button guide.
const PAD_INPUT_KEY = "ygo-pad-input";
// Whether gamepad input is enabled (localStorage PAD_INPUT_KEY; anything but '0' means on).
function padInputOn() {
  try {
    return localStorage.getItem(PAD_INPUT_KEY) !== "0";
  } catch {
    return true;
  }
}
// Controller input checkbox (localStorage PAD_INPUT_KEY).
document.addEventListener("change", (e) => {
  if (!e.target.matches("input[data-pad-input]")) return;
  try {
    localStorage.setItem(PAD_INPUT_KEY, e.target.checked ? "1" : "0");
  } catch {}
  if (e.target.checked) padControl?.restart?.();
});
// Stack Duplicate Cards checkbox.
document.addEventListener("change", (e) => {
  if (!e.target.matches("input[data-deck-stacks]")) return;
  setStacks(e.target.checked);
  if (screen === "draft") renderDraft();
  else if (screen === "tag") tagUI?.render();
});
// Draws the achievements grouped into sections (characters, difficulties, sleeves ...), as tiles three or more to a row
// (user, 2026-12-25, UI idea 71.1).
function renderAchievements() {
  const groups = [
    ["Characters", (a) => a.id.startsWith("character:")],
    [
      "Difficulties",
      (a) => !a.id.startsWith("sleeve:") && /level|difficulty/i.test(a.id),
    ],
    ["Gallery", (a) => /gallery/i.test(a.id)],
    [
      "Milestones",
      (a) =>
        !a.id.startsWith("character:") &&
        !a.id.startsWith("sleeve:") &&
        !/level|difficulty|gallery/i.test(a.id),
    ],
    ["Card Sleeves", (a) => a.id.startsWith("sleeve:")],
  ];
  shell(
    "Collection",
    `${collectionNavigation("achievements")}<div class="achievement-tools"><label>Sort<select data-achievement-sort>${ACHIEVEMENT_SORTS.map((sort) => `<option value="${sort}" ${sort === achievementSort ? "selected" : ""}>${sort}</option>`).join("")}</select></label></div><div class="scroll">${groups
      .map(([title, test]) => {
        const rows = sortAchievements(
          state.achievements.filter(
            (a) =>
              !a.id.startsWith("card:") && !a.id.startsWith("pack:") && test(a),
          ),
        );
        return rows.length
          ? `<h2>${title}</h2><div class="achievement-grid">${rows.map((a) => `<section class="panel achievement ${a.done ? "complete" : ""}"><img loading="lazy" class="achievement-art" src="assets/${a.image}" alt=""><div class="achievement-text"><h3>${esc(a.name)}</h3><b>${a.done ? "COMPLETED" : "IN PROGRESS"}</b><p>${esc(a.description)}</p></div><progress max="${a.target}" value="${Math.min(a.value, a.target)}"></progress><small>${Math.min(a.value, a.target)} / ${a.target} · ${a.cumulative ? "Across all runs" : "Best run"} · ${esc(a.reward)}</small></section>`).join("")}</div>`
          : "";
      })
      .join("")}</div>`,
  );
}

// Draws a simple list of the relics the current run owns.
function renderRelics() {
  shell(
    "Relics",
    `<div class="scroll cardgrid">${Object.entries(content.artifacts)
      .filter(([id]) => state.run?.artifacts.includes(id))
      .map(
        ([id, a]) =>
          `<section class="panel"><img style="height:100px" src="${relicImage(content.artifactInfo[id].art)}">${relicCountBadge(id)}<h3>${esc(a[0])}</h3><p>${esc(a[2])}</p><small>${a[1]} coins</small></section>`,
      )
      .join("")}</div>`,
  );
}

let collectionKind = "cards",
  relicTab = "Normal Relics",
  relicTabCounts = {},
  collectionQuery = "",
  collectionType = "All types",
  collectionAttribute = "All attributes",
  collectionEffect = "Any effect",
  collectionRegistration = "All cards";

let collectorLeaders = [];

// Draws the Collection tab listing the surviving Ultimate Collector duelists fetched from the server.
async function renderCollectorLeaderboard() {
  shell(
    "Collection",
    `${collectionNavigation("collectors")}<p>Loading surviving duelists…</p>`,
  );

  try {
    const config = await fetch("./multiplayer-config.json").then((response) =>
      response.json(),
    );
    const response = await fetch(
      config.signalingUrl.replace(/\/$/, "") + "/v2/collector/leaderboard",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      },
    );
    if (!response.ok) throw Error("Leaderboard unavailable.");
    const result = await response.json();
    if (screen !== "collection" || collectionKind !== "collectors") return;
    collectorLeaders = result.leaderboard;
    shell(
      "Collection",
      `${collectionNavigation("collectors")}<div class="scroll"><div class="collector-leader-grid">${
        collectorLeaders
          .map((leader, i) => {
            const duelist = content.characters[leader.character],
              rank = rankFor(leader.wins);
            return btn(
              `${duelist ? `<img src="assets/${esc(duelist.sprite)}" alt="${esc(duelist.name)}">` : ""}<span class="collector-rank">${esc(rank)}</span><span class="collector-slot-name">${i + 1}. ${esc(leader.name)}</span><small>${leader.wins} wins</small>`,
              "collector-decklist",
              `data-index="${i}" data-rank="${rank.toLowerCase()}"`,
              "collector-slot",
            );
          })
          .join("") || "<p>No surviving match winners yet.</p>"
      }</div></div>`,
    );
  } catch (error) {
    const reason = await explainOnlineError(error);
    if (screen === "collection")
      shell(
        "Collection",
        `${collectionNavigation("collectors")}<p>${esc(reason)}</p>`,
      );
  }
}

let collectionSort = "Default";

// Collection sort and filter drop-downs.
document.addEventListener("change", (e) => {
  if (e.target.matches("[data-collection-sort]")) {
    collectionSort = e.target.value;
    renderCollection();
  }
});

let registeredSource = null,
  registeredSet = new Set();

// True if the card is in the profile's registered (seen) cards; the set is rebuilt only when that list changes.
function registeredCard(id) {
  if (registeredSource !== state.registeredCards) {
    registeredSource = state.registeredCards;
    registeredSet = new Set(registeredSource || []);
  }
  return registeredSet.has(Number(id));
}

// Starter decks first, then Structure Decks, each oldest first.
const collectionDecks = () =>
  [...(content.preconstructedDecks || [])].sort(
    (a, b) =>
      a.name.includes("Structure") - b.name.includes("Structure") ||
      a.date.localeCompare(b.date),
  );
// Collection › Cards lists real cards only: a run's randomized cards are not part of the game's collection (Discord, 2026-11-17).
// Cached per content.cards array and length, so Related Cards keeps its index (related-cards.js caches by list).
let collectionCache = null;
// The cards the Collection shows: every card except randomized ones (cached per content array).
const collectionCards = () => {
  const all = content.cards;
  if (collectionCache?.all !== all || collectionCache.n !== all.length)
    collectionCache = {
      all,
      n: all.length,
      list: all.filter((cardInfo) => !isRandomId(cardInfo.id)),
    };
  return collectionCache.list;
};
// Collection › Packs search also finds the packs holding a card of that name, in English or the game's language (TheLarvi,
// Discord 2026-11-26: "highlight packs that hold a card we want to pull for"). Names are read once per pack and language.
const packNames = new Map();
// Collection search: does pack pid contain a card matching the query (3+ letters; per-language cache).
function packHoldsCard(pid, query) {
  const wanted = foldSearch(query).trim();
  if (wanted.length < 3 || String(pid).startsWith("deck:")) return false;
  const key = pid + "|" + currentLanguage();
  let names = packNames.get(key);
  if (!names) {
    const pack = content.packs.find((x) => x.id === pid);
    names = pack
      ? [...new Set([...(pack.common || []), ...(pack.rare || [])])].map(
          (id) => {
            const cardInfo = card(id);
            return cardInfo
              ? foldSearch(
                  cardInfo.name + " " + (localCardText(cardInfo)?.name || ""),
                )
              : "";
          },
        )
      : [];
    packNames.set(key, names);
  }
  return names.some((name) => name.includes(wanted));
}
// Collection › Relics shows every fused relic: undiscovered ones as a silhouette with the name only, never the effect
// or the relics that make it (user, 2026-12-07; nayeemhi asked for a tally of undiscovered relics).
const liveFused = () =>
  (content.fusedRelics || []).filter(
    (id) =>
      content.artifacts[id] && !(content.retiredArtifacts || []).includes(id),
  );
// The Collection's fused relic tally: fused relics in the game, and how many this profile has fused.
const fusedTotal = () => liveFused().length,
  fusedFound = () =>
    liveFused().filter((id) => (state.profile?.fused_relics || []).includes(id))
      .length;
// Tab buttons for the relic kinds in the Collection.
function relicTabButtons() {
  return `<span class="relic-tabs" role="tablist">${relicKinds.map((kind) => btn(`<span>${kind}</span>${collectionQuery ? ` <small>${relicTabCounts[kind] || 0}</small>` : ""}`, "relic-tab", `data-tab="${kind}" role="tab" aria-selected="${kind === relicTab}"`, kind === relicTab ? "primary" : "")).join("")}</span>`;
}
// Collection › My decks (Discord Dec 23, TricMagic; dev: "also allow players to make new custom decks from there"):
// the saved decks of Free Duels and Watch CPU duel, opened in the deck editor (collection-decks.js).
let collectionDeckEditor = null,
  collectionEditor = null;
async function savedCollectionDecks() {
  if (!collectionEditor)
    collectionEditor = collectionEditorContent(
      content,
      Object.keys(content.cpuWatchDecks || {}).length
        ? content
        : await command("cpu-catalog"),
    );
  useSavedRandomCards();
  return collectionDeckList(collectionEditor, collectionEditor.cpuDecks);
}
async function renderCollectionDecks() {
  const list = await savedCollectionDecks();
  if (screen !== "collection" || collectionKind !== "decks") return;
  shell(
    "Collection",
    collectionNavigation("decks") + collectionDecksMarkup(content, list),
  );
}
function closeCollectionDeckEditor() {
  collectionDeckEditor?.destroy();
  collectionDeckEditor = null;
}
// Draws the Collection screen for collectionKind (cards, relics, packs, decks, achievements ...).
function renderCollection() {
  if (collectionKind === "decks") {
    void renderCollectionDecks();
    return;
  }
  if (collectionKind === "achievements") {
    renderAchievements();
    return;
  }
  if (collectionKind === "collectors") {
    void renderCollectorLeaderboard();
    return;
  }
  if (["personal", "global", "characters"].includes(collectionKind))
    collectionKind = "cards";
  if (collectionKind === "history") {
    renderRunHistory();
    return;
  }
  if (collectionKind === "replays") {
    void renderReplays();
    return;
  }
  if (collectionKind === "packs") renderPackCollection();
  else if (collectionKind === "relics") renderRelicCollection();
  else renderCardCollection();
}

let collectionList = null,
  collectionListKey = "";
// Draws a Collection page: tabs, one line of search and filters, the list. Returns where the list stood when the same
// list was only drawn again (a starred pack, a newly registered card), so it can go back there; else null.
function drawCollectionPage(tools, list) {
  const key = JSON.stringify([
      collectionKind,
      relicTab,
      collectionQuery,
      collectionType,
      collectionAttribute,
      collectionRegistration,
      collectionSort,
      collectionFavouritePacks,
      collectionPackCards,
      deckSearches.collection,
      currentLanguage(),
    ]),
    old = app.querySelector("[data-page-list]"),
    place =
      old && key === collectionListKey
        ? (collectionList?.place() ?? { scrollTop: old.scrollTop })
        : null;
  collectionListKey = key;
  collectionList?.stop();
  collectionList = null;
  shell(
    "Collection",
    `${collectionNavigation(collectionKind)}<div class="collection-tools">${tools}</div>${list}`,
  );
  return place;
}
// The search field of a Collection page with its button.
const collectionSearchField = (placeholder) =>
  `<span class="collection-search"><input id="collection-search" type="search" placeholder="${placeholder}" aria-label="${placeholder}" value="${esc(collectionQuery)}">${btn("Search", "collection-search")}</span>`;
const nameMatchesCollection = (name) =>
  name.toLowerCase().includes(collectionQuery.toLowerCase());

// Collection › Cards: what Sort can compare; ties keep the Default order (Discord, 2026-11-16: Spells and Traps mixed).
const collectionSorts = {
  Default: () => 0,
  Name: (a, b, rank) => rank.get(a.id) - rank.get(b.id),
  ATK: (a, b) => (b.atk || 0) - (a.atk || 0),
  DEF: (a, b) => (b.defense || 0) - (a.defense || 0),
  Level: (a, b) =>
    (b.level || 0) - (a.level || 0) || (b.atk || 0) - (a.atk || 0),
  // Shiny ones first (user, 2026-12-28).
  "Shiny Cards": (a, b) => isShiny(b.id) - isShiny(a.id),
};
const REGISTRATION_FILTERS = ["All cards", "Registered", "Missing"];
// The cards that pass the search and the filters, sorted.
function collectionCardRows({ rank }) {
  const compare = collectionSorts[collectionSort];
  return collectionCards()
    .map((cardInfo) => card(cardInfo.id))
    .filter(
      (cardInfo) =>
        cardMatchesQuery(cardInfo, collectionQuery) &&
        matchesFilters(
          cardInfo,
          collectionType,
          collectionAttribute,
          "Any effect",
        ) &&
        matchesSearch(cardInfo, "collection") &&
        (collectionRegistration === "All cards" ||
          registeredCard(cardInfo.id) ===
            (collectionRegistration === "Registered")),
    )
    .sort((a, b) => compare(a, b, rank) || frameLevelName(a, b));
}
function collectionCardTools(shown) {
  const all = collectionCards(),
    registered = all.filter((cardInfo) => registeredCard(cardInfo.id)).length,
    options = (values, current) =>
      values
        .map(
          (value) =>
            `<option value="${value}" ${value === current ? "selected" : ""}>${value}</option>`,
        )
        .join("");
  return `${collectionSearchField("Search collection")}${searchButton("collection")}${collectionFilters()}<label>Sort<select data-collection-sort>${options(Object.keys(collectionSorts), collectionSort)}</select></label><select data-collection-filter="registration" aria-label="Registration">${options(REGISTRATION_FILTERS, collectionRegistration)}</select><span class="collection-count">${shown < all.length ? `<small>${shown} cards</small>` : ""}<small class="registration-progress">${registered} / ${all.length} registered</small></span>`;
}
// The name is written in the game's language at once: a tile that changed its height later would move the list.
const collectionCardTile = (id, name) =>
  `<button class="cardbtn ${registeredCard(id) ? "card-registered" : ""}" data-inspect="${id}"><img loading="lazy" src="${image(id)}">${shinyFoil(id)}<span>${esc(name)}</span></button>`;
// Collection › Cards: an endless list with a strip of letters beside it (user, 2026-12-25).
function renderCardCollection() {
  const order = nameOrder(collectionCards()),
    rows = collectionCardRows(order),
    place = drawCollectionPage(
      collectionCardTools(rows.length),
      `<div class="collection-body">${cardListMarkup(rows.length ? "" : '<p class="collection-empty">No cards match these filters.</p>')}${letterBar(lettersOf(rows, order))}</div>`,
    ),
    letters = app.querySelector(".letter-bar");
  collectionList = startCardList(app.querySelector("[data-page-list]"), {
    count: rows.length,
    tile: (index) =>
      collectionCardTile(rows[index].id, order.name.get(rows[index].id)),
    letterAt: (index) =>
      collectionSort === "Name" ? order.letter.get(rows[index].id) : null,
    onLetter: (letter) => markLetter(letters, letter),
    place,
  });
  watchLetterBar(letters, showCollectionLetter);
}
// Shows the cards of one letter; that needs the list in name order.
function showCollectionLetter(letter) {
  if (collectionSort !== "Name") {
    const onStrip = document.activeElement?.closest?.(".letter-bar");
    collectionSort = "Name";
    renderCollection();
    // The page was drawn anew: the keyboard stays on the letter it pressed.
    if (onStrip)
      app
        .querySelector(`[data-letter="${letter}"]`)
        ?.focus({ preventScroll: true });
  }
  collectionList?.showLetter(letter);
}

// Draws a Collection page whose tiles stand under headings, with a button per heading on top.
function drawGroupedPage(tools, groups, tile, barName, empty) {
  const place = drawCollectionPage(
      tools,
      groupedList(groups, tile, barName, empty),
    ),
    list = app.querySelector("[data-page-list]");
  if (place) list.scrollTop = place.scrollTop;
  watchJumpBar(list.querySelector(".jump-bar"));
}
// The boosters and preconstructed decks that pass the search and the filters, each with its kind as its group.
function collectionPackRows() {
  loadActiveFavourites();
  const rows = [
    ...content.packs.map((pack) => ({
      id: pack.id,
      name: pack.name,
      img: `assets/packs/${pack.id}.jpg`,
      group: isFavouritePack(pack.id) ? "Favourite packs" : packKind(pack),
      matches: collectionPackCards
        ? packFilterCount(content, pack.id, collectionPackCards)
        : 0,
    })),
    ...collectionDecks().map((deck) => ({
      id: "deck:" + deck.id,
      name: deck.name,
      img: `assets/decks/${deck.art}.jpg`,
      group: deckKind(deck),
      deck: true,
      matches: 0,
    })),
  ].filter(
    (row) =>
      (!collectionFavouritePacks || isFavouritePack(row.id)) &&
      (!collectionPackCards || row.matches) &&
      (nameMatchesCollection(row.name) ||
        packHoldsCard(row.id, collectionQuery)),
  );
  return rows.sort((a, b) => b.matches - a.matches);
}
function collectionPackTile(row) {
  const tile = `<button class="cardbtn" data-do="collection-item" data-id="${row.id}"><img loading="lazy" src="${row.img}"><span>${esc(row.name)}</span>${row.matches ? `<small class="pack-match-count" title="Matching cards in this pack">${row.matches}</small>` : ""}</button>`;
  return row.deck
    ? tile
    : `<div class="collection-pack${isFavouritePack(row.id) ? " favourite-pack" : ""}">${tile}${packStar(row.id, row.name, "collection-pack-fav")}</div>`;
}
// Collection › Packs.
function renderPackCollection() {
  drawGroupedPage(
    `${collectionSearchField("Search packs or cards")}${btn('<span aria-hidden="true">★</span> <span>Favourites</span>', "collection-favourite-packs", `aria-pressed="${collectionFavouritePacks}"`, collectionFavouritePacks ? "primary" : "")}${packCardsFilter()}`,
    listGroups(collectionPackRows(), PACK_KINDS),
    collectionPackTile,
    "Kinds of packs",
    `<p class="collection-empty">${collectionFavouritePacks ? "No favourite packs yet. Tap ☆ on a pack here or in the shop." : "No packs match."}</p>`,
  );
}

// Undiscovered fused relics: one group at the end, so no effect group shows what they do.
const UNDISCOVERED = "Not discovered yet";
// The relics that pass the search, each with its effect group; counts them per relic tab on the way.
function collectionRelicRows() {
  const fused = content.fusedRelics || [],
    found = state.profile?.fused_relics || [],
    rows = sortRelicCollection(
      Object.entries(content.artifacts)
        .filter(([id]) => !(content.retiredArtifacts || []).includes(id))
        .map(([id, relic]) => ({
          id,
          name: relic[0],
          locked: fused.includes(id) && !found.includes(id),
        }))
        .filter((row) =>
          row.locked
            ? nameMatchesCollection(row.name)
            : relicMatchesQuery(row.id, collectionQuery),
        ),
      content.artifacts,
      fused,
      content.artifactInfo,
    );
  relicTabCounts = Object.fromEntries(
    relicKinds.map((kind) => [
      kind,
      rows.filter((row) => row.relicKind === kind).length,
    ]),
  );
  return rows
    .filter((row) => row.relicKind === relicTab)
    .map((row) => ({
      ...row,
      group: row.locked ? UNDISCOVERED : row.effectGroup,
    }));
}
function collectionRelicTile({ id, name, locked }) {
  const art = `<div class="collection-relic-art">${relicArtwork(relicImage(content.artifactInfo[id].art), 'loading="lazy"')}</div><span>${esc(name)}</span>`;
  return locked
    ? `<div class="cardbtn relic-undiscovered" title="Not discovered yet">${art}</div>`
    : `<button class="cardbtn" data-do="collection-item" data-id="${id}">${art}</button>`;
}
// Collection › Relics: one sub-tab per relic kind.
function renderRelicCollection() {
  const groups = listGroups(collectionRelicRows(), [
    ...relicEffectGroups,
    UNDISCOVERED,
  ]);
  drawGroupedPage(
    `${relicTabButtons()}${collectionSearchField("Search relics")}${relicTab === "Fused Relics" ? `<span class="collection-count"><small class="registration-progress">${fusedFound()} / ${fusedTotal()} discovered</small></span>` : ""}`,
    groups,
    collectionRelicTile,
    "Kinds of relics",
    '<p class="collection-empty">No matching relics.</p>',
  );
}
// Turns the page of an endless Collection list: Page Up, Page Down, Home and End, and a controller's triggers.
// Returns the first tile then on show, so a controller's selection can go there.
function turnCollectionPage(direction) {
  const list = !modal.open && app.querySelector("[data-page-list]");
  return list ? turnPage(list, direction) : null;
}
const PAGE_KEYS = { PageUp: -1, PageDown: 1 };
document.addEventListener("keydown", (e) => {
  const list = !modal.open && app.querySelector("[data-page-list]");
  if (!list || e.target.matches?.("input,select,textarea")) return;
  if (PAGE_KEYS[e.key]) turnPage(list, PAGE_KEYS[e.key]);
  else if (e.key === "Home")
    collectionList ? collectionList.showStart() : (list.scrollTop = 0);
  else if (e.key === "End")
    collectionList
      ? collectionList.showEnd()
      : (list.scrollTop = list.scrollHeight);
  else return;
  e.preventDefault();
});

let tutorialPage = 0,
  tutorialReturn = "title";

// Draws the How to Play page from content.tutorial, topic tutorialPage (modes/how-to-play.js).
function renderTutorial() {
  const unlocked = new Set(sandboxUnlocked() ? ["sandbox"] : []);
  shell(
    "How to play",
    howToPlayMarkup(content.tutorial, tutorialPage, { btn, esc, unlocked }),
    "",
    "tutorial-page",
  );
  showCurrentTopic(app);
}

// Original Japanese Names (user, 2026-11-23): display only, through i18n.js; cards keep their names.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-japanese-names]")) return;
  state.settings.japaneseNames = e.target.checked;
  setJapaneseNames(state.settings.japaneseNames, japaneseNames);
  await command("settings", state.settings);
});
// Silences one volume line of Settings › Sound or brings it back (sound-lines.js); Mute all sounds is the Master line.
async function setLineMuted(line, muted) {
  muteLine(state.settings, line, muted, state.settingsDefaults);
  drawSoundLines(document, state.settings, state.settingsDefaults);
  markSettings();
  track(screenMusic());
  if (!muted) playVolumeSample(line);
  await command("settings", state.settings);
}
// Mute All checkbox.
document.addEventListener("change", (e) => {
  if (e.target.matches("[data-mute-all]"))
    void setLineMuted("master", e.target.checked);
});
// The defaults the Settings screen marks changes against; Compatibility Mode's depends on the browser.
const settingDefaults = () =>
  state?.settingsDefaults && {
    ...state.settingsDefaults,
    controls: { "[data-compatibility-mode]": compatibilityBrowser() },
  };
// Marks the settings that differ from their default, in Settings and in the duel's settings window (setting-defaults.js).
function markSettings() {
  for (const root of document.querySelectorAll(
    ".settings-pane, .duel-settings",
  ))
    markChangedSettings(root, settingDefaults());
}
// Every switch and slider of those two; a slider only once it is let go, so nothing moves under the finger.
document.addEventListener("change", (e) => {
  if (e.target.closest?.(".settings-pane, .duel-settings")) markSettings();
});
// Reduce Motion checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-reduce-motion]")) return;
  state.settings.reduceMotion = e.target.checked;
  applyDisplayOptions(state.settings);
  await command("settings", state.settings);
});
// Legacy Animations checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-legacy-animations]")) return;
  state.settings.legacyAnimations = e.target.checked;
  applyDisplayOptions(state.settings);
  await command("settings", state.settings);
});
// Randomized Cards checkbox (random_cards.py allowed).
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-randomized-cards]")) return;
  state.settings.randomizedCards = e.target.checked;
  await command("settings", state.settings);
});
// Notch Space checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-notch-space]")) return;
  state.settings.notchSpace = e.target.checked;
  applyDisplayOptions(state.settings);
  dispatchEvent(new Event("resize"));
  await command("settings", state.settings);
});
// Greyed-out Activate with its reason (activation-reasons.js) can be switched off (user, 2026-11-14).
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-explain-actions]")) return;
  state.settings.explainActions = e.target.checked;
  await command("settings", state.settings);
});
// Faster Animations checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-faster-animations]")) return;
  state.settings.fasterAnimations = e.target.checked;
  await command("settings", state.settings);
});

// Performance Mode checkbox (the duel background redraws).
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-performance-mode]")) return;
  state.settings.performanceMode = e.target.checked;
  document.dispatchEvent(new Event("duel-background-change"));
  await command("settings", state.settings);
});

// One visual-effect checkbox: stored in settings.effectsOff (a list of effects turned off).
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-visual-effect]")) return;
  const off = new Set(state.settings.effectsOff || []);
  off[e.target.checked ? "delete" : "add"](e.target.dataset.visualEffect);
  state.settings.effectsOff = [...off];
  applyEffectOptions(state.settings.effectsOff);
  drawEffectPresets();
  await command("settings", state.settings);
});
// Skip Pack Animations checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-skip-packs]")) return;
  state.settings.skipPackAnimations = e.target.checked;
  await command("settings", state.settings);
});
// Spin/Slots Effects (user, 2026-11-23): off, the boss and reward slot reels show their result without spinning.
const spinOff = () => state.settings?.spinEffects === false;
// Spin/Slots Effects checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-spin-effects]")) return;
  state.settings.spinEffects = e.target.checked;
  drawEffectPresets();
  await command("settings", state.settings);
});
// Pause When Hidden checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-pause-hidden]")) return;
  state.settings.pauseWhenHidden = e.target.checked;
  syncInspectionPause();
  await command("settings", state.settings);
});
// Deck columns Auto checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-hold-read]")) return;
  state.settings.holdToRead = e.target.checked;
  await command("settings", state.settings);
});
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-explain-prompts]")) return;
  state.settings.explainPrompts = e.target.checked;
  if (screen === "duel") renderDuel();
  await command("settings", state.settings);
});
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-double-play]")) return;
  state.settings.doubleClickPlay = e.target.checked;
  await command("settings", state.settings);
});
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-legacy-chain]")) return;
  state.settings.legacyChainSometimes = e.target.checked;
  await command("settings", state.settings);
});
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-auto-toss]")) return;
  state.settings.autoToss = e.target.checked;
  await command("settings", state.settings);
});
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-deck-columns-auto]")) return;
  const auto = e.target.checked,
    slider = document.getElementById("deck-columns");
  state.settings.deckColumns = auto ? 0 : 10;
  if (slider) {
    slider.disabled = auto;
    slider.value = auto ? DECK_COLUMNS_MAX : 10;
    slider.nextElementSibling.textContent = deckColumnsLabel(
      state.settings.deckColumns,
    );
  }
  applyDisplayOptions(state.settings);
  await command("settings", state.settings);
});
// Deck trait counts checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-deck-traits-toggle]")) return;
  state.settings.deckTraitCounts = e.target.checked;
  await command("settings", state.settings);
  if (screen === "draft") renderDraft();
});
// Deck split view checkbox (deckSplitSet remembers that the player chose).
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-deck-split-toggle]")) return;
  state.settings.deckSplit = e.target.checked;
  state.settings.deckSplitSet = true;
  applyDisplayOptions(state.settings);
  await command("settings", state.settings);
});
// Auto-Pick Single Choices checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-auto-pick-single]")) return;
  state.settings.autoPickSingle = e.target.checked;
  await command("settings", state.settings);
});
// Online chat checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-online-chat-setting]")) return;
  state.settings.onlineChat = e.target.checked;
  if (!e.target.checked) setChatPlace(null);
  else if (tagUI) syncOnlineChat(tagUI);
  await command("settings", state.settings);
});
// Auto placement checkbox (autoPlacementSet remembers that the player chose).
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-auto-placement]")) return;
  state.settings.autoPlacement = e.target.checked;
  state.settings.autoPlacementSet = true;
  await command("settings", state.settings);
});
// Auto-Placement (2026-11-06): summoning, setting or activating a card picks its zone the way the CPU does. Only plain
// placements on your own side; zones on the opponent's side and zones to disable are still chosen by hand.
// True when Auto-Placement will answer this zone prompt itself, so its zones are not highlighted (user, 2026-11-07).
function autoPlaces(pending) {
  if (
    !(state?.settings?.autoPlacement || lesson) ||
    pending?.player !== 0 ||
    pending.type !== M.SELECT_PLACE ||
    screen !== "duel" ||
    (tagUI && !tagUI.session.duelReady)
  )
    return false;
  const places = engine
    .choices(pending)
    .map((choice) => choice.response.places?.[0]);
  return (
    places.length > 0 &&
    places.every(
      (place) =>
        place &&
        place.player === 0 &&
        [L.MZONE, L.SZONE].includes(place.location),
    )
  );
}
// The engine's automatic zone choice for a place prompt, or null when the player must choose.
function autoPlacement(pending) {
  return autoPlaces(pending) ? engine.auto(pending) : null;
}
// Auto-Pick Single Choices (user, 2026-11-23; on by default, silent): a card prompt whose every listed card must be
// chosen and that cannot be cancelled answers itself. Prompts with Cancel (an attack target, a Tribute Summon) still ask.
function autoSingle(pending) {
  if (
    state?.settings?.autoPickSingle === false ||
    lesson ||
    pending?.player !== 0 ||
    screen !== "duel" ||
    (tagUI && !tagUI.session.duelReady)
  )
    return null;
  if (
    ![M.SELECT_CARD, M.SELECT_TRIBUTE].includes(pending.type) ||
    pending.can_cancel ||
    !pending.selects?.length
  )
    return null;
  const all = pending.selects.map((_, i) => i),
    weight =
      pending.type === M.SELECT_TRIBUTE
        ? pending.selects.reduce(
            (total, choice) => total + (choice.release_param || 1),
            0,
          )
        : all.length;
  if (
    pending.min < 1 ||
    all.length > pending.max ||
    weight < pending.min ||
    all.length !== (pending.type === M.SELECT_TRIBUTE ? 1 : pending.min)
  )
    return null;
  return {
    type: pending.type === M.SELECT_TRIBUTE ? R.SELECT_TRIBUTE : R.SELECT_CARD,
    indicies: all,
  };
}

// Settings rows (2026-10-29 redesign): a name and one-line description on the left, the control on the right.
// Every id and data attribute is unchanged, so the existing change/input handlers keep working.
const settingToggle = (title, desc, attr, checked) =>
  `<label class="set-row"><span class="set-text"><b>${title}</b>${desc ? `<small>${desc}</small>` : ""}</span><input type="checkbox" class="switch" ${attr} ${checked ? "checked" : ""}></label>`;
// Markup of a slider settings row; id names the input the settings handler reads.
const settingSlider = (title, desc, id, value, min, max, step, unit) =>
  `<div class="set-row set-slider"><span class="set-text"><label for="${id}"><b>${title}</b></label>${desc ? `<small>${desc}</small>` : ""}</span><span class="set-control"><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"><output>${value}${unit}</output></span></div>`;
// Duel music (user, 2026-11-27): Settings › Sound opens a roster of every opponent; tapping one lists every track with a
// preview button, and the pick is saved by name in settings.opponentMusic. Character settings pick one track per duelist
// (settings.characterMusic by index) that plays whenever you play that duelist. Boss duels always keep the boss's music.
let musicPreview = null;
// Looks up a soundtrack entry by id.
const soundtrackById = (id) =>
  (content.soundtrack || []).find((track) => track.id === id);
// Every Ultimate Collector shares one roster entry and one pick (user, 2026-11-27).
const UC_MUSIC = "Ultimate Collectors",
  musicKey = (duelist) =>
    duelist?.ultimate_collector ? UC_MUSIC : duelist?.name;
// The roster of opponents (grouped by musicKey) listed in the "Music per Opponent" setting.
const musicOpponents = () => {
  const seen = new Map();
  for (const [i, duelist] of Object.entries(content.characters || {})) {
    const name = musicKey(duelist);
    if (name && !seen.has(name))
      seen.set(name, { index: +i, name, sprite: duelist.sprite });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
};
// Music per screen (player request, Dec 10: "have the other music instances (menu, deck edit, receive cards, etc) be
// selectable"; "maybe 20 or so songs ... swap between them when I want without making a new mod each time"): the player
// picks one or more tracks for each screen from the whole soundtrack, mods' tracks included; picked tracks take turns.
// Saved in settings.screenMusic {screen: [track ids]} (storage.py keeps known screens and valid ids). Duels: a duelist's
// or opponent's own pick still wins, and boss duels keep the boss's music. The windows: src/audio/music-picker.js.
// The saved track ids a screen uses (settings.screenMusic), minus tracks that no longer exist; null if none.
function screenPicks(name) {
  const ids = state?.settings?.screenMusic?.[name];
  if (!Array.isArray(ids) || !ids.length) return null;
  const have = new Set((content?.soundtrack || []).map((track) => track.id)),
    list = ids.filter((id) => have.has(id));
  return list.length ? list : null;
}
// Settings row with the button that opens Music per Screen.
const screenMusicSetting = () =>
  `<div class="set-row"><span class="set-text"><b>Music per Screen</b><small>Choose the tracks of the menus, shop, pack opening, duels and more. Several tracks take turns.</small></span><button type="button" data-do="screen-music-roster">Choose tracks</button></div>`;
// What the two music windows list the tracks of.
const musicShown = { screen: SCREEN_MUSIC[0][0], opponent: "" };
// Music per Screen. key: list this screen's tracks (its own step on a narrow screen); none: the screens.
function screenMusicMenu(key) {
  stopMusicPreview();
  musicShown.screen = key || musicShown.screen;
  showMusicWindow(
    screenMusicView(
      {
        tracks: content.soundtrack || [],
        picks: state.settings.screenMusic || {},
        shown: musicShown.screen,
        picking: !!key,
      },
      esc,
    ),
    { root: modal, dialog, btn },
  );
}
// Saves (or clears) a track choice for a screen and persists the setting.
async function pickScreenMusic(key, id, clear = false) {
  const all = { ...(state.settings.screenMusic || {}) },
    list = new Set(all[key] || []);
  if (clear) list.clear();
  else if (list.has(id)) list.delete(id);
  else list.add(id);
  if (list.size) all[key] = [...list];
  else delete all[key];
  state.settings.screenMusic = all;
  await command("settings", state.settings);
  if (
    musicContext === key ||
    (key === "duel" && musicContext !== screenMusic())
  )
    track(screenMusic(), true);
  screenMusicMenu(key);
}
// Settings row group for the music pickers (per screen and per opponent).
const duelMusicSetting = () =>
  screenMusicSetting() +
  `<div class="set-row"><span class="set-text"><b>Music per Opponent</b><small>Choose the track each opponent plays. Boss duels keep the boss's music.</small></span><button type="button" data-do="music-roster">Choose tracks</button></div>`;
// Stops a track preview and returns to the screen's own music.
function stopMusicPreview() {
  if (!musicPreview) return;
  musicPreview = null;
  markPlaying(modal, null);
  track(screenMusic());
}
// Closing a window ends any music preview.
modal.addEventListener("close", stopMusicPreview);
// Music per Opponent. name: list this opponent's tracks (its own step on a narrow screen); none: the opponents.
function opponentMusicMenu(name) {
  stopMusicPreview();
  const opponents = musicOpponents(),
    shown = name || musicShown.opponent || opponents[0]?.name || "",
    collectors = shown === UC_MUSIC,
    own = collectors ? null : soundtrackById(duelTheme(shown));
  musicShown.opponent = shown;
  showMusicWindow(
    opponentMusicView(
      {
        tracks: content.soundtrack || [],
        picks: state.settings.opponentMusic || {},
        shown,
        picking: !!name,
        opponents,
        first: {
          title: own ? `Default · ${own.title}` : "Default track",
          game: own?.game || (collectors ? "Each collector's own music" : ""),
        },
      },
      esc,
    ),
    { root: modal, dialog, btn },
  );
}
// The one track of a duelist, for every duel with them. Back sits where Close usually is (user, 2026-11-27).
function characterMusicMenu(index) {
  stopMusicPreview();
  const rows = duelTrackRows(
    {
      kind: "character",
      key: index,
      chosen: state.settings.characterMusic?.[index],
      first: { title: "None", game: "Each opponent's music plays" },
      tracks: content.soundtrack || [],
    },
    esc,
  );
  dialog(
    `${content.characters[index]?.name || ""} · Your music`,
    `<p class="muted">Plays in every duel with this duelist, except boss duels.</p><div class="music-list">${rows.join("")}</div>`,
    false,
  );
  modal
    .querySelector(".modal-head")
    ?.insertAdjacentHTML(
      "beforeend",
      btn("Back", "character-settings-back", `data-char-index="${index}"`),
    );
}
// Saves a track pick for an opponent or character (settings.opponentMusic / characterMusic).
async function pickMusic(kind, key, id) {
  const field = kind === "opponent" ? "opponentMusic" : "characterMusic",
    all = { ...(state.settings[field] || {}) };
  if (id) all[key] = id;
  else delete all[key];
  state.settings[field] = all;
  await command("settings", state.settings);
  if (kind === "opponent") opponentMusicMenu();
  else openCharacterSettings(+key);
}
// One volume line: its speaker button and its slider, which keeps showing the old level while the line is silent.
const soundLine = (line, title, desc = "") =>
  soundLineMarkup(
    state.settings,
    line,
    title,
    settingSlider(
      title,
      desc,
      line,
      shownLevel(state.settings, line, state.settingsDefaults),
      0,
      100,
      1,
      "%",
    ),
    state.settingsDefaults,
  );
// Settings › Sound › Mute all sounds (user, 2026-12-01, after native Android audio was reverted): Master Volume 0, which
// suspends the audio engine and starts no sound element (audio-balance.js), so music and videos from other apps keep
// playing. Off brings the previous level back (settings.unmuteMaster).
const muteAllSetting = () =>
  settingToggle(
    "Mute all sounds",
    "Other apps' music and videos keep playing.",
    "data-mute-all",
    lineMuted(state.settings, "master"),
  );
// The Sound tab, in Settings and in a duel's Settings window.
const soundSettings = () =>
  muteAllSetting() +
  soundLine("master", "Master Volume") +
  soundLine("music", "Music") +
  duelMusicSetting() +
  soundLine("sound", "Sound Effects") +
  soundLine("voice", "Voice Lines", "Summons, finishers and taunts.") +
  soundLine("menu", "Menu Sounds");
// Music and Sound Effects in a duel's Options window (duel-options.js). Muted sound comes with its switch: the sliders
// alone would change nothing then.
const quickSoundSettings = () =>
  (lineMuted(state.settings, "master") ? muteAllSetting() : "") +
  soundLine("music", "Music") +
  soundLine("sound", "Sound Effects");
// Plays what a volume line sounds like now; Music is heard as it is.
function playVolumeSample(line) {
  if (line === "voice") playUISound("kill-perfect.wav", { spoken: true });
  if (line === "menu") menuSelectionSound();
  if (line === "master") playUISound("shop-select");
}
// The visual effects this device has a switch for; vibration only appears in the Android app.
const offeredEffects = () =>
  VISUAL_EFFECTS.filter(
    ([key]) => key !== "vibration" || window.ShadowNative?.vibrate,
  );
// The preset buttons above the effect switches; the one the switches match is shown as chosen.
const effectPresets = () =>
  effectPresetsMarkup(
    matchingPreset(
      state.settings,
      offeredEffects().map(([key]) => key),
    ),
  );
// The Effects switches of Settings and of the duel's settings window (effect-options.js).
const effectSettings = () =>
  effectPresets() +
  settingToggle(
    "Legacy Animations",
    "Removes the animations added in version 0.2.72.",
    "data-legacy-animations",
    !!state.settings.legacyAnimations,
  ) +
  offeredEffects()
    .map(([key, title, desc]) =>
      settingToggle(
        title,
        desc,
        `data-visual-effect="${key}"`,
        effectChosen(key), // the player's choice, not a Destiny Duel's Performance mode
      ),
    )
    .join("") +
  settingToggle(
    "Spin/Slots Effects",
    "Boss and reward slot reels spin before they stop.",
    "data-spin-effects",
    state.settings.spinEffects !== false,
  );
// Shows the preset that matches after a switch or a preset was pressed.
function drawEffectPresets() {
  const chosen = matchingPreset(
    state.settings,
    offeredEffects().map(([key]) => key),
  );
  for (const button of document.querySelectorAll('[data-do="effect-preset"]'))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.preset === chosen),
    );
}
// Sets every effect switch from one preset button.
async function chooseEffectPreset(id) {
  Object.assign(state.settings, presetSettings(id));
  applyEffectOptions(state.settings.effectsOff);
  for (const box of document.querySelectorAll("[data-visual-effect]"))
    box.checked = effectChosen(box.dataset.visualEffect);
  for (const box of document.querySelectorAll("[data-spin-effects]"))
    box.checked = state.settings.spinEffects;
  drawEffectPresets();
  markSettings();
  await command("settings", state.settings);
}
// One choice of the "Duel Look" picker; a paused look (display-options.js) is greyed out and cannot be chosen.
function duelLookChoice([id, name]) {
  const saved = state.settings.duelTheme || "",
    chosen = isPausedLook(saved) ? "" : saved,
    paused = isPausedLook(id);
  return `<label class="duel-look${paused ? " paused" : ""}"><input type="radio" name="duel-theme" value="${id}" ${id === chosen ? "checked" : ""} ${paused ? "disabled" : ""}><img src="${duelLookPreview(id)}" alt="" loading="lazy"><span>${esc(name)}${paused ? "<small>Temporarily unavailable</small>" : ""}</span></label>`;
}
// The "Duel Look" picker row (previews from display-options.js).
const duelThemeSetting = () =>
  `<div class="set-row set-looks"><span class="set-text"><b>Duel Look</b></span><div class="duel-looks" role="radiogroup" aria-label="Duel Look">${DUEL_THEMES.map(duelLookChoice).join("")}</div></div>`;
// Card Style: Standard cards, Anime style cards (user, 2026-12-25; frames by MOMMOS on Discord), RUSH Duel cards (user,
// 2026-12-29; template by 9558able on DeviantArt) or early OCG cards (user, 2026-12-30; frames by Deds on Discord), drawn
// by card-styles.js. Each choice shows the preview card in its own style; the drawn ones appear when Cosmetics opens.
const CARD_STYLE_PREVIEW = 46986414; // Dark Magician
const CARD_STYLES = [
  ["standard", "Standard cards"],
  ["anime", "Anime style cards"],
  ["rush", "RUSH Duel cards"],
  ["ocg", "Early OCG cards"],
];
const cardStyleSetting = () =>
  `<div class="set-row set-looks set-card-style"><span class="set-text"><b>Card Style</b><small class="card-style-credit">Anime frames by MOMMOS</small><small class="card-style-credit">RUSH Duel template by 9558able</small><small class="card-style-credit">OCG frames by Deds</small></span><div class="duel-looks card-styles" role="radiogroup" aria-label="Card Style">${CARD_STYLES.map(([id, name]) => `<label class="duel-look card-style"><input type="radio" name="card-style" value="${id}" ${id === (state.settings.cardStyle || "standard") ? "checked" : ""}><img src="${standardImage(CARD_STYLE_PREVIEW)}" alt="" data-card-style-preview="${id}"><span>${esc(name)}</span></label>`).join("")}</div></div>`;
// Puts the drawn previews into the Card Style row.
async function fillCardStylePreviews() {
  for (const [style] of CARD_STYLES.slice(1)) {
    const url = await cardStylePreview(CARD_STYLE_PREVIEW, style).catch(
      () => null,
    );
    const preview =
      url && document.querySelector(`[data-card-style-preview="${style}"]`);
    if (preview) preview.src = url;
  }
}
// Card Style radio buttons save the setting; the screens drawn next use the chosen pictures.
document.addEventListener("change", async (e) => {
  if (e.target.name !== "card-style") return;
  state.settings.cardStyle = e.target.value;
  applyDisplayOptions(state.settings);
  refreshStyledCards();
  warmStyledCards(state?.run?.pool);
  await command("settings", state.settings);
});
// Card sleeves (2026-11-12, sleeves.js): duelist sleeves (Challenge Level 6 wins) and card-art sleeves (their own
// conditions). Standard first, then every unlocked sleeve, then the locked ones greyed out; pressing a locked one
// says how to unlock it (user, 2026-11-12). The bronze, silver and gold sleeves shine here only, never in a duel.
// The credit line names Deds, the Discord player who drew the sleeve art (user, 2026-11-20).
const sleeveSetting = () => {
  const chosen = chosenSleeve(state.settings, state.profile, content),
    keys = allSleeves(content),
    open = keys.filter((key) => sleeveUnlocked(state.profile, key));
  // option: one radio tile (a locked one has data-sleeve-locked for the how-to-unlock text); row: sleeve key's tile.
  const option = (key, src, name, ok, checked, tier = "") =>
    `<label class="sleeve-option${ok ? "" : " locked"}" title="${esc(name)}"${tier ? ` data-tier="${tier}"` : ""}${ok ? (key === -1 ? "" : ` data-sleeve-earned="${esc(String(key))}"`) : ` data-sleeve-locked="${esc(String(key))}"`}><input type="radio" name="card-sleeve" value="${esc(String(key))}" ${checked ? "checked" : ""} ${ok ? "" : 'aria-disabled="true"'}><img src="${src}" alt="" loading="lazy"><span>${esc(name)}</span></label>`;
  const row = (key) =>
    option(
      key,
      sleeveImage(content, key),
      sleeveName(content, key),
      sleeveUnlocked(state.profile, key),
      chosen === key,
      sleeveTier(content, key),
    );
  // File order by default, so alternate arts of one card stay together; "Unlocked first" splits unlocked and locked
  // sleeves instead (user, 2026-11-21). The Sort list (user, 2026-12-09, sleeve-sort.js) reorders first; "Unlocked
  // first" then splits the sorted list the same way. Default is the file order above.
  const first = !!state.settings?.sleeveUnlockedFirst,
    sort = savedSleeveSort(),
    sorted = sortSleeves(content, keys, sort, {
      name: (key) => sleeveName(content, key),
      text: tr,
      locale: currentLocale(),
    }),
    openSet = new Set(open),
    list = first
      ? [
          ...sorted.filter((key) => openSet.has(key)),
          ...sorted.filter((key) => !openSet.has(key)),
        ]
      : sorted;
  return `<div class="set-row set-sleeves"><span class="set-text"><b>Card Sleeve</b><small class="sleeve-count">${open.length} / ${keys.length}</small><span class="sleeve-tools"><label class="sleeve-sort-by"><span>Sort</span><select data-sleeve-sort>${SLEEVE_SORTS.map((sortName) => `<option value="${sortName}" ${sortName === sort ? "selected" : ""}>${sortName}</option>`).join("")}</select></label><label class="sleeve-sort"><input type="checkbox" name="sleeve-sort" ${first ? "checked" : ""}><span>Unlocked first</span></label></span></span><p class="sleeve-credit">Sleeve designs by Deds</p><div class="sleeve-picker" role="radiogroup" aria-label="Card Sleeve">${option(-1, CARD_BACK, "Standard", true, chosen == null)}${list.map(row).join("")}</div></div>`;
};
// Redraws the picker after a sort change and gives focus back to that control, so a controller or keyboard stays put.
function redrawSleeves(from, focus) {
  const box = from.closest(".set-sleeves");
  if (!box) return;
  box.outerHTML = sleeveSetting();
  document
    .querySelector(`.set-sleeves ${focus}`)
    ?.focus({ preventScroll: true });
}
// Sleeve window checkbox: unlocked sleeves first.
document.addEventListener("change", async (e) => {
  if (e.target.name !== "sleeve-sort") return;
  state.settings.sleeveUnlockedFirst = e.target.checked;
  redrawSleeves(e.target, 'input[name="sleeve-sort"]');
  await command("settings", state.settings);
});
// Sleeve sort drop-down.
document.addEventListener("change", (e) => {
  if (!e.target.matches?.("[data-sleeve-sort]")) return;
  saveSleeveSort(e.target.value);
  redrawSleeves(e.target, "[data-sleeve-sort]");
});
// 50K survey, Dec 10: an unlocked sleeve says what earned it on a right-click or a long press (Android sends the long
// press as contextmenu too); a plain tap still picks it.
document.addEventListener("contextmenu", (e) => {
  const earned = e.target.closest?.("[data-sleeve-earned]");
  if (!earned) return;
  e.preventDefault();
  const raw = earned.dataset.sleeveEarned,
    key = /^\d+$/.test(raw) ? Number(raw) : raw,
    how = sleeveCondition(content, key);
  if (how)
    toast(`${sleeveName(content, key)} · ${tr("Earned")}: ${how}`, {
      replace: true,
    });
});
// Tapping a locked sleeve shows its unlock condition.
document.addEventListener("click", (e) => {
  const locked = e.target.closest?.("[data-sleeve-locked]");
  if (locked) {
    e.preventDefault();
    const raw = locked.dataset.sleeveLocked;
    toast(sleeveCondition(content, /^\d+$/.test(raw) ? Number(raw) : raw), {
      replace: true,
    });
  }
});
document.addEventListener("sleeve-mark", (e) => {
  if (["draft"].includes(e.detail)) void command("sleeve-mark", e.detail);
});
// Online wins and losses (Discord Dec 9, online-record.js): the profile keeps them, the reply is the new tally.
setOnlineResultSink((entries) =>
  command("online-result", entries).then((record) => {
    if (record && state?.profile) state.profile.online_record = record;
  }),
);
setDraftRatingSource({
  read: () => state?.profile?.draft_rating,
  send: async (report) => {
    const record = await command("draft-rating", report);
    if (record && state?.profile) state.profile.draft_rating = record;
  },
});
// Card sleeve radio buttons: saves the chosen sleeve.
document.addEventListener("change", async (e) => {
  if (e.target.name !== "card-sleeve") return;
  const raw = e.target.value,
    key = /^-?\d+$/.test(raw) ? Number(raw) : raw;
  if (key !== -1 && !sleeveUnlocked(state.profile, key)) return;
  state.settings.sleeve = key;
  await command("settings", state.settings);
});
// A sleeve unlocked by anything the player did (not a sync or an import) gets its own popup.
function announceSleeves(before, action) {
  if (
    !before ||
    ["init", "import-profile", "select-slot"].includes(action) ||
    String(action).startsWith("device-sync") ||
    String(action).startsWith("cloud")
  )
    return;
  for (const id of state?.profile?.sleeves_earned || [])
    if (!before.has(id))
      toast(`Card sleeve unlocked: ${sleeveName(content, id)}`);
}
// Auto shows the column count last seen in the deck editor, so players can pick a nearby size.
let autoDeckColumns = 0;
// Text beside the Deck Card Size slider: the chosen count, or under Auto the count last seen.
const deckColumnsLabel = (value) =>
  value >= DECK_COLUMNS_MIN
    ? `${value} per row`
    : autoDeckColumns
      ? `${autoDeckColumns} per row`
      : "";
// Auto is its own switch (2026-11-06): while on, the slider sits full and greyed out; turning it off starts at 10 per row.
const deckColumnsSlider = () => {
  const value = Number(state.settings.deckColumns) || 0,
    auto = value < DECK_COLUMNS_MIN;
  return settingSlider(
    "Deck Card Size",
    "Cards per row in the deck editor.",
    "deck-columns",
    auto ? DECK_COLUMNS_MAX : value,
    DECK_COLUMNS_MIN,
    DECK_COLUMNS_MAX,
    1,
    "",
  )
    .replace('type="range"', `type="range"${auto ? " disabled" : ""}`)
    .replace(
      /<output>.*?<\/output>/,
      `<output>${deckColumnsLabel(value)}</output><label class="deck-columns-auto"><span>Auto</span><input type="checkbox" class="switch" data-deck-columns-auto ${auto ? "checked" : ""}></label>`,
    );
};
// Text Size and UI Scale (2026-11-15, Discord: small on 4K screens), see size-steps.js.
const sizeSettings = () =>
  textSizeMarkup(state.settings.textSize) +
  uiScaleMarkup(state.settings.uiScale);
// The example under them: the first card's name and text, drawn at the chosen sizes with everything else.
const EXAMPLE_CARDS = [46986414, 89631139, 38033121]; // Dark Magician, Blue-Eyes White Dragon, Dark Magician Girl
const sizeExample = () =>
  sizeExampleMarkup({
    cards: EXAMPLE_CARDS.map(image),
    name: esc(card(EXAMPLE_CARDS[0]).name),
    text: esc(displayCardText(card(EXAMPLE_CARDS[0]).desc)),
  });
// Saves a text size and shows it at once.
async function chooseTextSize(size) {
  state.settings.textSize = size;
  drawTextSize(document, size);
  markSettings();
  applyDisplayOptions(state.settings);
  await command("settings", state.settings);
}
// Screen Orientation (TheGamer3000, itch.io; user 2026-11-22): the Android app only (MainActivity.setOrientation). Auto
// follows the phone as before; the webapp never shows it.
const ORIENTATIONS = [
  ["auto", "Auto"],
  ["portrait", "Portrait"],
  ["landscape", "Landscape"],
];
// Tells the Android app to lock or free the screen orientation per the setting.
function applyOrientation() {
  try {
    window.ShadowNative?.setOrientation?.(
      state.settings?.orientation || "auto",
    );
  } catch {}
}
// Orientation picker; only shown in the Android app.
const orientationSetting = () =>
  window.ShadowNative?.setOrientation
    ? `<div class="set-row"><span class="set-text"><b>Screen Orientation</b></span><select data-orientation aria-label="Screen Orientation">${ORIENTATIONS.map(([orientation, label]) => `<option value="${orientation}" ${(state.settings.orientation || "auto") === orientation ? "selected" : ""}>${label}</option>`).join("")}</select></div>`
    : "";
// Screen orientation drop-down.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-orientation]")) return;
  state.settings.orientation = e.target.value;
  applyOrientation();
  await command("settings", state.settings);
});
// The display options group of the settings screen.
const displaySettings = () =>
  orientationSetting() +
  settingToggle(
    "Notch Space",
    "Keep buttons clear of a phone notch or camera cutout.",
    "data-notch-space",
    state.settings.notchSpace !== false,
  ) +
  deckColumnsSlider() +
  settingToggle(
    "Split Deck Editor",
    "Deck and collection side by side.",
    "data-deck-split-toggle",
    state.settings.deckSplit,
  ) +
  settingToggle(
    "Deck Attribute and Type Counts",
    "Show how many monsters of each Attribute and Type your Deck holds.",
    "data-deck-traits-toggle",
    !!state.settings.deckTraitCounts,
  ) +
  settingToggle(
    "Reduce Motion",
    "",
    "data-reduce-motion",
    state.settings.reduceMotion,
  ) +
  settingToggle(
    "Original Japanese Names",
    "Duelists use their original Japanese names. Card names stay the same.",
    "data-japanese-names",
    !!state.settings.japaneseNames,
  );
// CPU Action Delay (user 2026-11-24, Discord game speed request): 0–1000 ms added before every CPU action (not its passes).
const cpuDelay = () =>
  Math.max(0, Math.min(1000, Number(state?.settings?.cpuDelay) || 0));
globalThis.shadowCpuDelay = cpuDelay;
// Slider for the extra delay before each CPU action (0 to 1000 ms).
function cpuDelaySetting() {
  return settingSlider(
    "CPU Action Delay",
    "Extra wait before each CPU action.",
    "cpu-delay",
    cpuDelay(),
    0,
    1000,
    50,
    " ms",
  );
}
// Slider for how long the manual-response window waits (0 to 2000 ms, default 200).
function manualResponseWindowSetting() {
  const value = Math.max(
    0,
    Math.min(2000, Number(state.settings.manualResponseWindow ?? 200) || 0),
  );
  return settingSlider(
    "Response Window",
    "Time to chain on the opponent’s turn.",
    "manual-response-window",
    value,
    0,
    2000,
    50,
    " ms",
  );
}
// The gameplay options group of the settings screen.
function gameplaySettings() {
  return (
    settingToggle(
      "Stack Duplicate Cards",
      "Copies of a card show as one card in the deck editor.",
      "data-deck-stacks",
      stacksOn(),
    ) +
    settingToggle(
      "Pause When Tabbed Out",
      "",
      "data-pause-hidden",
      state.settings.pauseWhenHidden !== false,
    ) +
    settingToggle(
      "Hold to Read Cards",
      "Touch screens: hold a card in a duel to read it, let go to close it.",
      "data-hold-read",
      state.settings.holdToRead !== false,
    ) +
    settingToggle(
      SHARED_MARKS_LABEL,
      SHARED_MARKS_NOTE,
      "data-shared-marks",
      !!state.settings.sharedMarks,
    ) +
    settingToggle(
      "Randomized Cards",
      "Single player: Random Packs and relics that give randomized cards can appear.",
      "data-randomized-cards",
      state.settings.randomizedCards !== false,
    ) +
    settingToggle(
      "Double-Click to Play",
      "Double-click a card of yours to Summon, Set or attack with it.",
      "data-double-play",
      !!state.settings.doubleClickPlay,
    ) +
    settingToggle(
      "Faster Animations",
      "Only your own actions.",
      "data-faster-animations",
      state.settings.fasterAnimations,
    ) +
    settingToggle(
      "Skip Pack Animations",
      "Opened packs go straight to the summary of your pulls.",
      "data-skip-packs",
      !!state.settings.skipPackAnimations,
    ) +
    settingToggle(
      "Explain Unavailable Actions",
      "Greyed-out Activate buttons tell you why.",
      "data-explain-actions",
      state.settings.explainActions !== false,
    ) +
    settingToggle(
      "Explain Response Prompts",
      "A popup says what ✓ and ✕ do when you can chain or activate a card.",
      "data-explain-prompts",
      !!state.settings.explainPrompts,
    ) +
    settingToggle(
      "Controller Input",
      "Turn off to ignore gamepads and controllers.",
      "data-pad-input",
      padInputOn(),
    ) +
    settingToggle(
      "Controller Button Guide",
      "",
      "data-pad-legend",
      padLegendOn(),
    ) +
    settingToggle(
      "Auto-Placement",
      "Picks the zone for your cards.",
      "data-auto-placement",
      state.settings.autoPlacement,
    ) +
    settingToggle(
      "Auto-Pick Single Choices",
      "When a prompt has only one possible card, it is picked for you.",
      "data-auto-pick-single",
      state.settings.autoPickSingle !== false,
    ) +
    settingToggle(
      "Online chat",
      "The chat button in Tag, Draft Duels and Ultimate Collector rooms. Off hides it and ignores incoming messages.",
      "data-online-chat-setting",
      state.settings.onlineChat !== false,
    ) +
    settingToggle(
      "Legacy Chain Sometimes",
      "Chain sometimes goes back to its old rules for when to ask.",
      "data-legacy-chain",
      !!state.settings.legacyChainSometimes,
    ) +
    settingToggle(
      "Automatic Coins and Dice",
      "Your coins and dice are thrown right away, with no tap to start them.",
      "data-auto-toss",
      !!state.settings.autoToss,
    ) +
    manualResponseWindowSetting() +
    cpuDelaySetting() +
    '<div class="set-row keyboard-shortcuts"><span class="set-text"><b>Keyboard Shortcuts</b><small>Space: next phase · Enter: confirm · C: chain prompts · L: duel log</small></span></div>'
  );
}
// Frame cap (2026-11-09): frame-cap.js, at most 120 frames a second; lower caps use less power.
const fpsCapValue = () =>
  Math.max(
    30,
    Math.min(120, Math.round((Number(state.settings.fpsCap) || 120) / 10) * 10),
  );
// FPS cap slider and background options of the duel settings.
function duelBackgroundSetting() {
  return (
    settingSlider(
      "FPS Cap",
      "Lower uses less power.",
      "fps-cap",
      fpsCapValue(),
      30,
      120,
      10,
      " FPS",
    ) +
    settingToggle(
      "Performance Mode",
      "Fewer decorative effects.",
      "data-performance-mode",
      state.settings.performanceMode,
    ) +
    settingToggle(
      "Simple Backgrounds",
      "Uses less battery.",
      "data-simple-backgrounds",
      state.settings.simpleBackgrounds,
    ) +
    settingToggle(
      "Compatibility Mode",
      "Fixes flickering in some browsers.",
      "data-compatibility-mode",
      compatibilityEnabled(),
    ) +
    (fullscreenOffered()
      ? settingToggle(
          "Fullscreen",
          "Hides the browser bars. F11 works too.",
          "data-fullscreen",
          !!document.fullscreenElement,
        )
      : "")
  );
}
// In-duel settings (2026-11-04): the same rows as the Settings page, grouped into tabs, with the Duel Look switchable mid-duel.
const DUEL_SETTINGS_TABS = [
  ["look", "Look"],
  ["sound", "Sound"],
  ["gameplay", "Gameplay"],
  ["effects", "Effects"],
  ["character", "Character"],
];
let duelSettingsTab = "look";
// The settings panes available from inside a duel (look, sound, gameplay, effects, character).
function duelSettingsMarkup() {
  const panes = {
    look:
      duelThemeSetting() +
      sizeSettings() +
      settingToggle(
        "Reduce Motion",
        "",
        "data-reduce-motion",
        state.settings.reduceMotion,
      ),
    sound: soundSettings(),
    gameplay: gameplaySettings(),
    effects:
      effectSettings() + "<h3>Performance</h3>" + duelBackgroundSetting(),
    character: duelCharacterPane(),
  };
  if (!panes[duelSettingsTab]) duelSettingsTab = "look";
  return `<div class="settings settings-v2 settings-dialog duel-settings"><nav class="duel-set-tabs" role="tablist" aria-label="Duel settings sections">${DUEL_SETTINGS_TABS.map(([tabKey, label]) => `<button type="button" role="tab" data-do="duel-settings-tab" data-tab="${tabKey}" aria-selected="${tabKey === duelSettingsTab}" class="${tabKey === duelSettingsTab ? "active" : ""}">${esc(label)}</button>`).join("")}</nav>${DUEL_SETTINGS_TABS.map(([tabKey]) => `<div class="duel-set-pane" role="tabpanel" data-pane="${tabKey}" ${tabKey === duelSettingsTab ? "" : "hidden"}>${panes[tabKey]}</div>`).join("")}</div>`;
}
// Character settings (character-settings.js): saved card marks per character, from the character select gear or the
// duel's Character tab. The duel's character is the run's (in Tag, this player's own run).
// Final Countdown's turns left, under the turn number (CITYDRIVER, Discord 2026-11-18). The activation turn counts as
// turn 1 and the duel ends at the end of turn 20, so the last turn shows 1.
// Discord Dec 9 (Nori): the chips sit in their own row below the turn pill (mobile.css .final-countdowns), not inside it.
function finalCountdownChips() {
  const list = engine?.finalCountdowns || [],
    turn = engine?.turn || 0,
    chips =
      finalCountdownChipList(list, turn) +
      lastingTrapChips(engine?.lastingTraps || [], {
        image,
        name: (code) => card(code)?.name || "",
        esc,
      });
  return chips ? `<div class="final-countdowns">${chips}</div>` : "";
}
// Chips for effects counting down to a final turn (20 turns after they started).
function finalCountdownChipList(list, turn) {
  return list
    .map((x) => {
      const left = Math.max(0, 20 - (turn - x.turn)),
        mine = x.player === 0;
      return `<span class="final-countdown ${mine ? "own" : "enemy"} ${left <= 3 ? "urgent" : ""}" title="Final Countdown (${mine ? "yours" : "opponent"}): ${left} turns left" aria-label="Final Countdown (${mine ? "yours" : "opponent"}): ${left} turns left"><i aria-hidden="true">⌛</i>${left}</span>`;
    })
    .join("");
}
// Index of the duelist whose run is on screen (Tag room's run when in Tag), or null.
const duelCharacter = () => {
  const run = snapshot?.tag ? tagUI?.view?.run : state.run;
  return Number.isInteger(run?.character) ? run.character : null;
};
// A duelist's settings: the content of the character settings window and of the duel's Character tab.
const characterPaneFor = (index) =>
  characterPane(
    state.settings,
    index,
    content.characters[index]?.name || "",
    packName,
    (id) => soundtrackById(id)?.title || id,
    paneLoadouts(index),
  );
// Character settings pane shown in the duel settings window.
function duelCharacterPane() {
  const i = duelCharacter();
  return i === null
    ? '<p class="muted">No character in this duel.</p>'
    : characterPaneFor(i);
}
// Sends state.settings to the backend to persist character settings changes.
async function saveCharacterSettings() {
  try {
    await command("settings", state.settings);
  } catch (error) {
    toast(error.message);
  }
}
// A mark set during a run, saved for the character too when its "Save marks from runs" switch is on.
function keepRunMark(index, id, mark) {
  if (!Number.isInteger(index) || !keepsRunMarks(state.settings, index)) return;
  setSavedMark(
    state.settings,
    marksKey(state.settings, index, state.run?.variant || 0),
    id,
    mark,
  );
  void saveCharacterSettings();
}
// A Tag run starts with this player's saved Character settings marks: sent once per room, on the first round only, so a
// mark removed later is not added back.
const tagMarksSent = new Set();
// Sends the player's saved card marks to the Tag room before round 1 starts.
function sendSavedTagMarks(view) {
  const run = view?.run,
    code = tagUI?.session?.code;
  if (
    !run ||
    !code ||
    run.round !== 0 ||
    view.phase === "lobby" ||
    !tagUI?.session?.connected
  )
    return;
  const key = code + ":" + view.seat,
    marks = characterSettings(
      state.settings,
      state.settings.sharedMarks ? SHARED_MARKS : run.character,
    ).marks;
  if (tagMarksSent.has(key) || !Object.keys(marks).length) return;
  tagMarksSent.add(key);
  void tagUI.session.request("marks", marks).catch((error) => {
    tagMarksSent.delete(key);
    console.warn("Saved marks:", error.message);
  });
}
let charEditor = null;
const paneLoadouts = (index) => {
  const c = content.characters[index];
  return c?.alternate && !c.copycat
    ? [c.loadout_name || "Loadout 1", c.alternate.name || "Loadout 2"]
    : null;
};
// Opens a duelist's settings window (marks, favourite packs); `from` says where to return on close.
function openCharacterSettings(index, from = "select") {
  charEditor = null;
  dialog("Character settings", characterPaneFor(index));
  modal.dataset.characterFrom = from;
}
// Redraws every open character settings pane for that duelist.
function refreshCharacterPanes(index) {
  for (const box of modal.querySelectorAll(
    `.character-settings[data-char-index="${index}"]`,
  ))
    box.outerHTML = characterPaneFor(index);
}
// Shows the favourite packs of an open character settings pane again and saves them.
function favouritePacksChanged(row) {
  loadActiveFavourites();
  refreshFavouritePacksRow(
    row,
    packsFor(state.settings, +row.dataset.charIndex),
    packName,
  );
  void saveCharacterSettings();
}
// The favourite packs of a character settings pane: its + (Done), a tap on a pack, and Clear.
function favouritePacksAction(action, button) {
  const row = button.closest(".char-packs-row"),
    index = +row.dataset.charIndex,
    favourites = () => packsFor(state.settings, index);
  if (action === "char-packs-add") {
    const { start, rest } = packSources(
      content.characters[index],
      content.packs,
    );
    togglePackPicker(row, {
      allPacks: [...start, ...rest],
      favourites,
      holdsCard: packHoldsCard,
      packName,
    });
    return;
  }
  if (action === "char-packs-clear") clearPackFavourites(state.settings, index);
  else {
    const { pack } = button.dataset;
    setPackFavourite(state.settings, index, pack, !favourites().includes(pack));
  }
  favouritePacksChanged(row);
}
let marksCardIndex = null;
// Card id -> card map for the marks editor (rebuilt only when the content changes).
const marksCardsById = () => {
  if (marksCardIndex?.all !== content.cards)
    marksCardIndex = {
      all: content.cards,
      map: new Map(
        collectionCards().map((cardInfo) => [cardInfo.id, cardInfo]),
      ),
    };
  return marksCardIndex.map;
};
// Cards from the whole collection or one pack (user, 2026-11-18).
const marksSourceCards = (source) => {
  if (!source || source === "all") return collectionCards();
  const pack = content.packs.find((pack) => pack.id === source);
  return pack ? packCards(pack, marksCardsById()) : collectionCards();
};
// Fills the marks editor's card list for the current search, filter and page.
function fillMarksEditor() {
  const body = modal.querySelector(".char-marks-body");
  if (!body || !charEditor) return;
  const list = editorCards(
      marksSourceCards(charEditor.source),
      state.settings,
      charEditor.index,
      charEditor,
    ),
    grid = editorGrid(
      list,
      state.settings,
      charEditor.index,
      charEditor.page,
      image,
    );
  charEditor.page = grid.page;
  body.innerHTML = grid.html;
}
// index: a character, "<character>@<loadout>" for a loadout's own marks (setPerLoadout), or SHARED_MARKS, opened from the
// settings of character `owner`.
function openMarksEditor(index, owner = Number(String(index).split("@")[0])) {
  const from =
      modal.dataset.characterFrom || (screen === "duel" ? "duel" : "select"),
    loadout = Number(String(index).split("@")[1] || 0),
    c = content.characters[owner];
  charEditor = {
    index,
    owner,
    query: "",
    filter: "all",
    source: "all",
    page: 0,
    from,
  };
  deckBarHost(MARKS_KEY, {
    cards: () => marksSourceCards(charEditor?.source),
    render: () => {
      const bar = modal.querySelector(".char-marks-bar");
      if (bar) bar.innerHTML = marksBar();
      if (charEditor) charEditor.page = 0;
      fillMarksEditor();
    },
  });
  dialog(
    index === SHARED_MARKS
      ? "Every character · Card marks"
      : `${c?.name || "Character"}${loadout && c?.alternate ? ` · ${c.alternate.name}` : ""} · Card marks`,
    editorMarkup(index, charEditor, packSources(c, content.packs)),
  );
  fillMarksEditor();
}
// Search box of the marks editor.
document.addEventListener("input", (e) => {
  const search = e.target.closest?.("[data-char-marks-search]");
  if (!search || !charEditor) return;
  charEditor.query = search.value;
  charEditor.page = 0;
  fillMarksEditor();
});
// The search field over New Run's duelists.
document.addEventListener("input", (e) => {
  if (e.target.matches?.(".has-roster-tools [data-roster-search]"))
    searchRosterDuelists(e.target, content);
});
// Source and filter drop-downs of the marks editor.
document.addEventListener("change", (e) => {
  const source = e.target.closest?.("[data-char-marks-source]");
  if (source && charEditor) {
    charEditor.source = source.value;
    charEditor.page = 0;
    fillMarksEditor();
    modal.querySelector(".char-marks-body")?.scrollIntoView({ block: "start" });
    return;
  }
  const filter = e.target.closest?.("[data-char-marks-filter]");
  if (filter && charEditor) {
    charEditor.filter = filter.value;
    charEditor.page = 0;
    fillMarksEditor();
    return;
  }
  const keepMarks = e.target.closest?.("[data-char-keep-marks]");
  if (keepMarks) {
    setKeepRunMarks(
      state.settings,
      +keepMarks.dataset.charKeepMarks,
      keepMarks.checked,
    );
    void saveCharacterSettings();
  }
  // The same switch on the Gameplay tab of Settings and in every character's settings (Dec 25).
  if (e.target.closest?.("[data-shared-marks]")) {
    setSharedMarks(state.settings, e.target.checked);
    void saveCharacterSettings();
    const pane = e.target.closest(".character-settings");
    if (pane) refreshCharacterPanes(+pane.dataset.charIndex);
  }
  const pl = e.target.closest?.("[data-char-per-loadout]");
  if (pl) {
    const i = +pl.dataset.charPerLoadout;
    setPerLoadout(state.settings, i, pl.checked);
    void saveCharacterSettings();
    refreshCharacterPanes(i);
  }
});
// Tapping a card in the marks editor cycles its saved mark.
document.addEventListener("click", (e) => {
  const tile = e.target.closest?.("[data-char-mark]");
  if (!tile || !charEditor) return;
  e.preventDefault();
  const id = +tile.dataset.charMark,
    next = nextMark(
      Number(
        characterSettings(state.settings, charEditor.index).marks[String(id)] ||
          0,
      ),
    );
  setSavedMark(state.settings, charEditor.index, id, next);
  playUISound("deck-select");
  fillMarksEditor();
  void saveCharacterSettings();
});
// Hotkeys shows where a keyboard is likely: a mouse or trackpad is there (desktop browser, Windows/Linux apps).
// Display and Effects side by side (user, 2026-11-28).
const SETTINGS_TABS = [
  ["sound", "Sound"],
  ["gameplay", "Gameplay"],
  ["display", "Display"],
  ["effects", "Effects"],
  ["hotkeys", "Hotkeys"],
  ["devices", "Devices & App"],
  ["replays", "Replays & Stats"],
  ["about", "About and Tutorial"],
];
let settingsTab = "sound";

// Fullscreen (50K survey, Dec 10): browsers only; the Android app already fills the screen. Not saved: a browser only
// allows it after a click, so each visit starts windowed, and the switch follows F11 or Esc.
const fullscreenOffered = () =>
  !!document.fullscreenEnabled && !window.ShadowNative;
document.addEventListener("change", (e) => {
  if (!e.target.matches("[data-fullscreen]")) return;
  const on = e.target.checked;
  (on
    ? document.documentElement.requestFullscreen({ navigationUI: "hide" })
    : document.fullscreenElement
      ? document.exitFullscreen()
      : Promise.resolve()
  ).catch(() => {
    e.target.checked = !!document.fullscreenElement;
    toast("This browser did not allow fullscreen.");
  });
});
document.addEventListener("fullscreenchange", () => {
  for (const box of document.querySelectorAll("[data-fullscreen]"))
    box.checked = !!document.fullscreenElement;
});
// Simple Backgrounds checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-simple-backgrounds]")) return;
  state.settings.simpleBackgrounds = e.target.checked;
  document.dispatchEvent(new Event("duel-background-change"));
  await command("settings", state.settings);
});

// Compatibility mode is off by default, but auto-enables on Firefox where GPU compositing flickers.
const compatibilityBrowser = () => /firefox/i.test(navigator.userAgent);
// The compatibility setting: the player's choice, or the browser default when never chosen.
const compatibilityEnabled = () =>
  state.settings.compatibilityMode == null
    ? compatibilityBrowser()
    : !!state.settings.compatibilityMode;
// Toggles the compatibility-mode class on <html> and tells the duel background to redraw.
function applyCompatibilityMode() {
  document.documentElement.classList.toggle(
    "compatibility-mode",
    compatibilityEnabled(),
  );
  document.dispatchEvent(new Event("duel-background-change"));
}

// Compatibility Mode checkbox.
document.addEventListener("change", async (e) => {
  if (!e.target.matches("[data-compatibility-mode]")) return;
  state.settings.compatibilityMode = e.target.checked;
  applyCompatibilityMode();
  await command("settings", state.settings);
});

// Usage statistics checkbox.
document.addEventListener("change", (e) => {
  if (e.target.matches("[data-usage-stats]")) setStatsEnabled(e.target.checked);
  if (e.target.matches("[data-local-replays]"))
    setLocalReplays(e.target.checked); // Dec 23b
  void changeAutoUpdate(e.target, () =>
    toast("Could not save this setting. Try again later."),
  ).then(markSettings);
});

// Duel Look radio buttons (and the deck columns slider) save the settings.
document.addEventListener("change", async (e) => {
  if (e.target.name === "duel-theme") {
    state.settings.duelTheme = e.target.value;
    applyDisplayOptions(state.settings);
  }
  if (e.target.id === "deck-columns" || e.target.name === "duel-theme")
    await command("settings", state.settings);
});

// Cosmetics (user, 2026-11-12): the Duel Look, the Card Style and the card sleeve live on their own menu card, not in Settings.
// The Duel Look can still be switched inside a duel (duel settings, Look tab).
function renderCosmetics() {
  shell(
    "Cosmetics",
    `<div class="scroll cosmetics settings-v2"><section class="set-group">${duelThemeSetting()}</section><section class="set-group">${cardStyleSetting()}</section><section class="set-group">${sleeveSetting()}</section></div>`,
    "",
    "cosmetics-page",
  );
  void fillCardStylePreviews();
}
// Windows app, launcher build 12 (itch.io, AiSho, Dec 19: the game's files filled C:): the large game data (game files,
// downloaded updates, browser data) can move to another folder or drive. The launcher shows the folder picker and its own
// confirmation, then closes the game and opens it again from the new folder. Saves stay in Documents.
const dataFolderBridge = () =>
  typeof window.ShadowDesktop?.moveDataFolder === "function"
    ? window.ShadowDesktop
    : null;
const dataFolderSize = (n) =>
  n >= 1073741824
    ? `${(n / 1073741824).toFixed(1)} GB`
    : `${Math.max(1, Math.round(n / 1048576))} MB`;
setupHdCardArtWindow({ dialog, btn, size: dataFolderSize, toast });
function dataFolderSection() {
  if (!dataFolderBridge()) return "";
  return `<h3 class="saved-data-head">Game data folder</h3><p class="muted">Game files, updates and browser data. Your saves stay in Documents.</p><p class="muted data-folder-path" data-data-folder-path translate="no"></p><div class="settings-actions">${btn("Move game data…", "data-folder-move")}<span data-data-folder-reset hidden>${btn("Use default folder", "data-folder-reset")}</span></div>`;
}
async function fillDataFolder() {
  const d = dataFolderBridge();
  if (typeof d?.dataFolder !== "function") return;
  try {
    const r = await d.dataFolder(),
      line = document.querySelector("[data-data-folder-path]");
    if (!line || !r?.path) return;
    line.textContent =
      r.size >= 0 ? `${r.path} · ${dataFolderSize(r.size)}` : r.path;
    const reset = document.querySelector("[data-data-folder-reset]");
    if (reset) reset.hidden = !r.custom;
  } catch {}
}
// What the Hotkeys tab needs from here: the settings, saving them and drawing the tab again where it was scrolled.
const hotkeyHost = () => ({
  settings: state.settings,
  save: () =>
    void command("settings", state.settings).catch((e) => toast(e.message)),
  render: () => {
    if (screen !== "settings") return;
    const top = app.querySelector(".settings-pane")?.scrollTop || 0;
    renderSettings();
    const pane = app.querySelector(".settings-pane");
    if (pane) pane.scrollTop = top;
  },
  toast,
});
// Puts one Settings tab back to its defaults: its saved settings at once, then what is kept elsewhere, row by row.
async function resetSettingsTab(tab) {
  if (tab === "hotkeys") {
    hotkeyAction("hotkey-reset-all", null, hotkeyHost());
    return;
  }
  if (resettableTab(tab)) await resetSavedSettings(tab);
  for (const row of app.querySelectorAll(".settings-pane .setting-changed"))
    resetSettingRow(row, settingDefaults());
}
// Puts back the settings.json keys and browser storage of one tab, with the follow-ups the single switches run.
async function resetSavedSettings(tab) {
  for (const key of SETTINGS_RESET_STORAGE[tab] || [])
    try {
      localStorage.removeItem(key);
    } catch {}
  await command("settings", withoutTabSettings(state.settings, tab));
  applyDisplayOptions(state.settings);
  applyEffectOptions(state.settings.effectsOff || []);
  applyOrientation();
  setJapaneseNames(!!state.settings.japaneseNames, japaneseNames);
  syncInspectionPause();
  if (tab === "gameplay") {
    setStacks(true);
    padControl?.restart?.();
    if (tagUI) syncOnlineChat(tagUI);
  }
  document.dispatchEvent(new Event("duel-background-change"));
  dispatchEvent(new Event("resize"));
  track(screenMusic());
  renderSettings();
}
// Counts the saved replays for the box at the top of Replays & Stats.
async function fillReplayBox() {
  const kept = await replayCount().catch(() => null),
    box = app.querySelector("[data-replay-box]");
  if (!kept || !box) return;
  const date = new Date(kept.oldest).toLocaleDateString(
    document.documentElement.lang || undefined,
    { day: "numeric", month: "short", year: "numeric" },
  );
  box.outerHTML = replayBox(kept, KEPT_DUELS, esc(date), btn);
}
// The two ways to learn the game, as picture tiles in About and Tutorial.
const HELP_ART = {
  lesson: 46986414, // Dark Magician
  topics: 83764718, // Monster Reborn
};
const helpTiles = () =>
  helpTile({
    title: "Tutorial Duel",
    text: "A guided duel, about ten steps",
    picture: image(HELP_ART.lesson),
    action: "lesson-start",
  }) +
  helpTile({
    title: "How to Play",
    text: `${content.tutorial.length} short topics to read`,
    picture: image(HELP_ART.topics),
    action: "tutorial",
  });
// Draws the Settings screen with its panes (sound, effects, gameplay, display, devices and saves, replays, about; hotkeys on keyboard devices).
function renderSettings() {
  const panes = {
    sound: `${settingsPaneHead("Sound", "sound")}${soundSettings()}`,
    effects: `${settingsPaneHead("Effects", "effects")}<p class="muted">Turn off anything you would rather not see. Duels play out the same either way.</p>${effectSettings()}`,
    gameplay: `${settingsPaneHead("Gameplay", "gameplay")}${gameplaySettings()}`,
    // Language: the title screen's flag button and picker (user, 2026-11-08).
    display: `${settingsPaneHead("Display", "display")}<div class="size-settings">${sizeSettings()}${sizeExample()}</div><div class="set-row settings-language"><span class="set-text"><b>Language</b></span><button class="settings-language-button" data-do="language" aria-label="Language" title="Language">${flagSvg(currentLanguage())}<span>${esc(LANGUAGES.find(([code]) => code === currentLanguage())?.[1] || "English")}</span></button></div>${dualScreenSetting()}${displaySettings()}${hdCardArtSetting()}${duelBackgroundSetting()}${window.ShadowNative ? "" : settingToggle("Preload Game Assets", "Loads music and artwork at startup.", "data-preload-visuals", preloadVisualPreference() === "all")}`,
    // Saved Data lives in the Devices & App tab (2026-11-06).
    saves: `<h3 class="saved-data-head">Saved Data</h3><p class="muted">Your progress is always saved on this device, and updating the app keeps it.</p><div class="set-group">${cloudSettingsMarkup({ enabled: deviceBackup.isEnabled(), ...deviceBackup.status() }, btn, esc)}</div><details class="set-group"><summary>Other recovery options</summary><label class="set-file">Import a save file <input id="device-recovery-file" type="file" accept=".json,application/json"></label><p class="muted">A save backup exported from the browser version, or a recovery file from the admin.</p>${damagedCopyKept() ? `<p class="muted">A damaged save is kept on this device.</p><div class="settings-actions"><button type="button" data-damaged-save>${window.ShadowNative ? "Copy the damaged save" : "Download the damaged save"}</button></div>` : ""}</details><details class="set-group settings-danger"><summary>Reset Progress</summary><p>Remove all saved progress on this device.</p>${btn("Delete All Progress", "reset-progress", "", "danger")}${deviceBackup.status().code ? `<p>Remove your cloud save from the server. Progress on this device stays.</p>${btn("Delete My Cloud Save", "cloud-delete", "", "danger")}` : ""}</details>`,
    devices: `${settingsPaneHead("Devices &amp; App", "devices")}<p class="muted">Link Devices shares unlocks, achievements, card sleeves and challenge levels between your devices.</p><div class="settings-actions">${window.ShadowNative?.openUpdate ? btn("Check for Updates", "android-update") : window.ShadowDesktop?.checkForUpdates ? btn("Check for Updates", "desktop-update") : ""}${btn("Link Devices", "device-sync-open")}</div>${autoUpdateSetting(settingToggle)}${dataFolderSection()}`,
    replays: `${settingsPaneHead("Replays &amp; Stats", "replays")}${replayBox(null, KEPT_DUELS, "", btn)}<div class="set-row"><span class="set-text"><b>Duel Replays</b><small>Your last 100 duels. Uploading them helps improve the CPU; no account details are sent.</small></span>${btn("Upload Replays", "upload-replays")}</div><p id="replay-status" role="status" aria-live="polite"></p>${settingToggle("Save Replays on This Device", "Keeps your last 100 duels for Run History and uploading. Off, new duels are not saved; the ones already saved stay.", "data-local-replays", localReplaysOn())}<details class="set-group"><summary>Where are my replays kept?</summary><p class="muted">${esc("Replays are kept in the game's own storage on this device. The Windows, Linux and Android apps also save each duel as a file in their Replays folder. Clearing the game's data deletes the replays kept in the game. They are only uploaded when you press Upload Replays or send a flag.")}</p></details>${settingToggle("Share Global Statistics", "Anonymous totals only.", "data-usage-stats", statsEnabled())}`,
    about: `${settingsPaneHead("About and Tutorial", "about")}<div class="help-tiles">${helpTiles()}</div><div class="settings-actions">${btn("Credits", "credits")}</div><p class="notice settings-about">Yu-Gi-Oh: Rogue Duelist · A private fan experiment.<br>Card and character artwork © Konami. Duel rules: Project Ignis / ocgcore-wasm.</p><details class="set-group settings-advanced"><summary>Advanced</summary><label for="cheat-code">Testing Code</label><div class="settings-code"><input id="cheat-code" placeholder="Enter code">${btn("Apply", "cheat")}</div></details>`,
  };
  panes.devices += panes.saves;
  const keyboard = matchMedia("(any-pointer:fine)").matches;
  if (keyboard) panes.hotkeys = hotkeysPane();
  hotkeys.stopCapture();
  if (!panes[settingsTab] || settingsTab === "saves") settingsTab = "sound";
  const tabs = app.querySelector(".settings-tabs"),
    tabScroll = [tabs?.scrollLeft || 0, tabs?.scrollTop || 0];
  shell(
    "Settings",
    `<div class="settings-v2"><nav class="settings-tabs" role="tablist" aria-label="Settings sections">${SETTINGS_TABS.filter(
      ([tabKey]) => panes[tabKey],
    )
      .map(
        ([tabKey, label]) =>
          `<button role="tab" data-do="settings-tab" data-tab="${tabKey}" aria-selected="${tabKey === settingsTab}" class="${tabKey === settingsTab ? "active" : ""}">${esc(label)}</button>`,
      )
      .join(
        "",
      )}</nav><div class="scroll settings settings-pane" role="tabpanel">${panes[settingsTab]}</div></div><footer class="settings-footer">${btn("Back", "settings-back")}</footer>`,
    "",
    "settings-page",
  );
  const rail = app.querySelector(".settings-tabs");
  if (rail) [rail.scrollLeft, rail.scrollTop] = tabScroll;
  markSettings();
  if (settingsTab === "hotkeys")
    watchJumpBar(app.querySelector(".settings-pane .jump-bar"));
  if (settingsTab === "display") void fillHdCardArtRow();
  if (settingsTab === "replays") void fillReplayBox();
  if (settingsTab === "devices") {
    void fillDataFolder();
    void fillAutoUpdate().then(markSettings);
  }
}

// How long "Hold to delete everything" is held (Settings › Devices & App › Reset Progress).
const RESET_HOLD_MS = 3000;

let shadowVictoryKey = null,
  viewedRun = null;

// The shopkeeper's secret duel (user, 2026-11-18): the opponent shows Solomon's portrait and the name "Angry Grandpa".
function angryGrandpa(run) {
  if (run?.secret_challenge !== "relicless") return null;
  const solomon = content.characters.find((x) => x.name === "Solomon Muto");
  return solomon ? { ...solomon, name: "Angry Grandpa" } : null;
}
// Name of the Endless Mode loop challenger: Obelisk the Tormentor (opponent 75) from loop 2 on, else the 2004 World
// Champion (endless.challenge picks the same opponent).
function finalChallengeName(run) {
  const opponent =
    run.encore_opponent ?? (run.encore_won ? 0 : run.loop >= 1 ? 75 : 0);
  return opponent === 75
    ? content.characters[opponent]?.name || "Obelisk the Tormentor"
    : "2004 World Champion";
}

// Markup of the shareable run card canvas (1080x1350) on the ending screen.
const runCardFigure = () =>
    `<figure class="run-card"><canvas class="run-card-canvas" width="1080" height="1350" role="img" aria-label="Run summary"></canvas></figure>`,
  runCardShare = (extra = "", mainAction = true) =>
    `<div class="run-card-share"><div class="run-card-actions"><button class="${mainAction ? "primary " : ""}run-card-copy" data-do="copy-run-card" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>Copy image</button><button class="run-card-copy run-card-save" data-do="save-run-card" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>Download</button></div>${runCardDeckButton()}${extra}<p class="run-card-status" role="status" aria-live="polite"></p></div>`,
  runCardMarkup = () => runCardFigure() + runCardShare();

// Draws the ending screen for a won or lost run: result, run card, timeline, unlocks.
function renderEnding() {
  const run = state.run,
    won = run.stage === "complete";
  const victoryKey = String(run.started_at) + ":" + run.character,
    conquered =
      won &&
      run.challenge_level >= SHADOW_VICTORY_LEVEL &&
      !run.secret_challenge;
  if (
    conquered &&
    shadowVictoryKey !== victoryKey &&
    !run.reward_slots?.pending
  ) {
    shadowVictoryKey = victoryKey;
    showShadowVictory(() => (state.settings?.sound ?? 65) / 100);
  }
  const next =
    won &&
    !run.secret_challenge &&
    !run.easy &&
    run.challenge_level >= 0 &&
    run.challenge_level < 6
      ? run.challenge_level + 1
      : null;
  shell(
    won ? "Run complete" : "Game over",
    `<div class="scroll run-end" data-run-outcome="${won ? "victory" : "defeat"}"><div class="run-end-layout"><div class="run-end-left">${variantUnlockMarkup(run)}${won && run.sleeve_unlocked ? sleeveUnlockMarkup(run) : ""}${conquered ? shadowVictoryMarkup(esc(character().name)) : ""}${won && run.level_unlocked != null ? `<section class="level-unlock" aria-label="Challenge level unlocked">${unlockSparkles()}<h2>CHALLENGE LVL ${run.level_unlocked} UNLOCKED</h2><p>Clear a full run to unlock the next level for ${esc(character().name)}.</p></section>` : ""}<section class="run-end-unlocks"><h3>Unlocked during this run</h3><div class="run-end-unlock-list">${
      state.achievements
        .filter(
          (a) =>
            run.content_unlocks_earned?.includes(a.id) ||
            (a.id.startsWith("character:") &&
              run.unlocks_earned?.includes(+a.id.split(":")[1])),
        )
        .map(
          (a) =>
            `<span class="unlock-art"><img src="assets/${a.image}"><span>${esc(a.id === "feature:shadow-betting" ? "Unlocked Shadow Betting" : a.name)}</span></span>`,
        )
        .join("") ||
      (run.easy
        ? '<p class="muted">Easy runs earn no achievements or unlocks.</p>'
        : '<p class="muted">No new unlocks this run.</p>')
    }</div></section>${won ? newRecordsMarkup(run) : ""}</div>${runCardFigure()}<div class="run-end-right">${won ? "" : `<div class="run-end-next">${runAgainMarkup(run, content, { esc, btn })}</div>`}${runCardShare(runDeckSaveButton(run), won)}${won ? afterWinMarkup(run, next) : ""}</div></div></div>`,
  );
  mountEndingCard(run);
}
// What can follow a won run: the next challenge level (null when there is none), New Run and Endless Mode.
function afterWinMarkup(run, next) {
  return `<div class="run-end-next">${next != null ? `<button class="run-end-next-level" data-do="next-level-run" data-level="${next}"><span class="next-level-name">${esc(character().name)}</span><span class="next-level-shine">Challenge level ${next}</span></button>` : ""}${run.secret_challenge ? '<p class="run-end-gallery">Gallery unlocked!</p>' : ""}${btn("New Run", "characters", "", next != null ? "" : "primary")}${!run.secret_challenge && run.final_loop ? '<section class="run-end-loop run-end-final"><p>You conquered the final Endless Mode loop.</p></section>' : ""}${!run.secret_challenge && !run.final_loop && endlessAllowed(run, content) ? `<section class="run-end-loop"><p>${run.encore_won ? `${esc(finalChallengeName(run))} defeated. Continue to the next Endless Mode loop? Keep your cards, coins and relics. ${endlessLoopText(content)}` : `Continue to Endless Mode? Keep this deck, face ${esc(finalChallengeName(run))} and take on harder and harder loops.`}</p>${btn(run.encore_won ? "Next Endless loop" : "Continue to Endless Mode", run.encore_won ? "next-loop" : "champion", "", "run-end-loop-button")}</section>` : ""}</div>`;
}
// The first Level 6 win with a duelist unlocks their card sleeve (sleeves.js), chosen in Settings › Display.
function sleeveUnlockMarkup(run) {
  return `<section class="sleeve-unlock" aria-label="Card sleeve unlocked"><img src="${sleeveImage(content, run.character)}" alt=""><div><p class="sleeve-unlock-eyebrow">Card sleeve unlocked</p><h2>${esc(content.characters[run.character]?.name || "")}</h2><p>Choose it in Settings › Display.</p></div></section>`;
}
// The run that unlocks a character's second variant shows it off: its art, name, signature cards and starting relic.
function variantUnlockMarkup(run) {
  const base = content.characters[run.character],
    alt = base?.alternate;
  if (!run.variant_unlocked || !alt) return "";
  const cards = alt.cards
      .slice(0, 3)
      .map((name) => content.cards.find((row) => row.name === name)?.id)
      .filter(Boolean),
    relic = content.artifactInfo[alt.starting_relic];
  return `<section class="variant-unlock" aria-label="New variant unlocked" style="--variant-art:url('assets/${alt.background || `character-backgrounds/${run.character}.jpg`}')"><p class="variant-unlock-eyebrow">New variant unlocked</p><h2>${esc(alt.name)}</h2><div class="variant-unlock-cards">${cards.map((id) => `<img src="${image(id)}" alt="">`).join("")}</div>${relic ? `<p class="variant-unlock-relic">${relicArtwork(relicImage(relic.art))}<span>Starts with ${esc(content.artifacts[alt.starting_relic][0])}</span></p>` : ""}</section>`;
}
// The share card draws once its artwork loads; Copy stays disabled until then.
// A past run, from its history row. Older rows have no deck, so a win's card leaves it out.
function showRunCard(row) {
  const duelist = content.characters[row.character];
  if (!duelist) return;
  const deck = (row.deck || []).filter((id) => card(id)),
    run = {
      ...row,
      stage: row.result === "complete" ? "complete" : "gameover",
      pool: deck,
      selected: deck.map((_, i) => i),
    };
  viewedRun = run;
  dialog("", `<div class="run-card-dialog">${runCardMarkup()}</div>`);
  modal.classList.add("run-card-modal");
  const canvas = modal.querySelector(".run-card-canvas");
  mountRunCard(canvas, run, {
    content,
    character: duelist,
    card,
    cardImage: image,
    relicImage,
    assetURL,
    finalChallengeName,
  })
    .then(() => {
      if (canvas.isConnected) {
        modal
          .querySelectorAll(".run-card-copy")
          .forEach((b) => (b.disabled = false));
        offerRunCardDeck(modal);
      }
    })
    .catch((e) => {
      console.error(e);
      const status = modal.querySelector(".run-card-status");
      if (status)
        status.textContent = "The run summary image could not be drawn.";
    });
}

// "Add to saved decks" on the run end screen (user, Dec 14): the run's final deck joins My decks, so Free Duels (its
// tournament's own-deck picker too) and Watch CPU duel can play it. Once saved, the button reads "Saved" and saves nothing
// more for that deck. Randomized cards come along with their rolled effect (Discord, TricMagic; user Dec 21: "yes but
// make sure it doesn't break anything"): cpu-deck-editor.js packRunDeck keeps each one as the engine builds it, under an
// id of its own; only a card this device no longer has is left out.
setSavedDeckScope(
  (() => {
    const info = modsInfo();
    return info.active
      ? "mods:" +
          info.mods
            .map((m) => m.id)
            .sort()
            .join("+")
      : "";
  })(),
);
function runSavedDeck(r) {
  const ids = (r.selected || [])
      .map((i) => r.pool?.[i])
      .filter((id) => id != null),
    kept = ids.filter(
      (id) => card(id) && (!isRandomId(id) || randomCardEntry(id)),
    ),
    isExtra = (id) => isExtraDeckCard(card(id));
  return {
    deck: {
      main: kept.filter((id) => !isExtra(id)),
      extra: kept.filter(isExtra),
    },
    left: ids.length - kept.length,
    run: `${r.started_at}:${r.character}`,
  };
}
// My decks' randomized cards join the card list (pictures, Inspect, the CPU) before a screen lists or plays them.
function useSavedRandomCards() {
  try {
    addSavedRandomCards(savedRandomCards());
  } catch (e) {
    console.warn("Saved randomized cards:", e.message);
  }
}
const prepareSavedRandom = (engine) => {
  useSavedRandomCards();
  prepareEngine(engine);
};
function runDeckSaveButton(r) {
  const { deck, run } = runSavedDeck(r);
  if (!deck.main.length) return "";
  const saved = !!savedRunDeck(run, deck);
  return `<button class="run-card-copy run-save-deck" data-do="save-run-deck"${saved ? " disabled" : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${saved ? '<path d="m5 12 5 5 9-10"/>' : '<rect x="6" y="3" width="12" height="16" rx="2"/><path d="M12 8v6M9 11h6"/>'}</svg><span>${saved ? "Saved" : "Add to saved decks"}</span></button>`;
}
function askRunDeckName() {
  const r = state.run,
    b = app.querySelector(".run-save-deck");
  if (
    !r ||
    !b ||
    b.disabled ||
    document.querySelector("dialog.run-deck-name[open]")
  )
    return;
  const { deck, left, run } = runSavedDeck(r);
  if (!deck.main.length) return;
  const initial =
    `${character().name} ${new Date().toLocaleDateString(document.documentElement.lang || undefined, { day: "numeric", month: "short", year: "numeric" })}`.slice(
      0,
      40,
    );
  const d = document.createElement("dialog");
  d.className = "cde-name run-deck-name";
  d.innerHTML = `<form method="dialog"><h2>Add to saved decks</h2><p>It joins My decks in Free Duels and Watch CPU duel.</p>${left ? `<p>${left === 1 ? "1 randomized card is left out." : `${left} randomized cards are left out.`}</p>` : ""}<input aria-label="Deck name" maxlength="40" value="${esc(initial)}" autocomplete="off" enterkeyhint="done"><div><button type="button" data-no>Cancel</button><button class="primary" data-yes>Save</button></div></form>`;
  document.body.append(d);
  const input = d.querySelector("input");
  playUISound("inspect-open");
  d.querySelector("[data-no]").onclick = () => d.close();
  d.onclose = () => {
    d.remove();
    if (b.isConnected && !b.disabled) b.focus();
  };
  d.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const status = app.querySelector(".run-card-status");
    try {
      if (!savedRunDeck(run, deck))
        addSavedCPUDeck(
          input.value.replace(/\s+/g, " ").trim() || initial,
          deck,
          run,
          randomCardEntry,
        );
    } catch {
      if (status) status.textContent = "Storage is full or unavailable.";
      d.close();
      return;
    }
    b.disabled = true;
    b.querySelector("span").textContent = "Saved";
    b.querySelector("svg").innerHTML = '<path d="m5 12 5 5 9-10"/>';
    if (status) status.textContent = "Saved to My decks.";
    playUISound("deck-select");
    d.close();
  };
  d.showModal();
  input.focus();
  input.select();
}

// Draws the run card into its canvas and wires its copy/save buttons.
function mountEndingCard(run) {
  viewedRun = null;
  const canvas = app.querySelector(".run-card-canvas");
  if (!canvas) return;
  mountRunCard(canvas, run, {
    content,
    character: character(),
    card,
    cardImage: image,
    relicImage,
    assetURL,
    finalChallengeName,
  })
    .then(() => {
      if (canvas.isConnected) {
        app
          .querySelectorAll(".run-card-copy:not(.run-save-deck)")
          .forEach((b) => (b.disabled = false));
        offerRunCardDeck(app);
      }
    })
    .catch((e) => {
      console.error(e);
      const status = app.querySelector(".run-card-status");
      if (status)
        status.textContent = "The run summary image could not be drawn.";
    });
}

// Card ids of the signature monsters of the duelist and the opponent (shown in duel intro effects).
function duelSignatureMonsters() {
  const ids = new Set(
    [state.run.character, state.run.opponent]
      .filter(Number.isInteger)
      .flatMap((id) => {
        const duelist = content.characters[id];
        if (!duelist) return [];
        const names = [
          ...(duelist.cards || []),
          ...(duelist.alternate?.cards || []),
        ];
        return names
          .map((name) => content.cards.find((row) => row.name === name)?.id)
          .filter((id) => id && (card(id)?.data?.type || 0) & 1);
      }),
  );
  return ids;
}

// ---- Tutorial duel (2026-11-11): tutorial-duel.js is the script, tutorial-coach.js the bubble. ----
// While it runs, `lesson` holds the script, the coach and the real saved state. state.run is a stand-in that never
// reaches the backend: no response, result, stat, replay or cloud save is written, and leaving restores everything.
let lesson = null;
const LESSON_ASKED = "ygo-tutorial-asked";
// Records in localStorage (LESSON_ASKED) that the tutorial duel was offered, so it is not offered again.
function lessonAsked() {
  try {
    localStorage.setItem(LESSON_ASKED, "1");
  } catch {}
}
// Asked once, and only of someone who has never started a run on this device.
function lessonShouldAsk() {
  try {
    if (localStorage.getItem(LESSON_ASKED)) return false;
  } catch {
    return false;
  }
  return (
    !tagUI &&
    !(state.profile?.runs > 0) &&
    !(state.slots || []).some((slot) => slot.run)
  );
}
// Starts the guided tutorial duel; returnTo is the screen to go to afterwards.
async function startLesson(returnTo = "title") {
  if (lesson || tagUI || busy) return;
  busy = true;
  lessonAsked();
  const card = openVersus({
    players: [content.characters[LESSON_PLAYER]],
    opponents: [content.characters[LESSON_OPPONENT]],
    lp: [LESSON_LP, LESSON_LP],
    tip: false,
  });
  const saved = state;
  try {
    if (!engine || engine.tagFacade)
      engine = await new MobileDuel([
        ...content.cards,
        ...content.tokenCards,
      ]).init();
    else engine.destroy();
    const run = {
      character: LESSON_PLAYER,
      opponent: LESSON_OPPONENT,
      first_player: 0,
      pool: [...LESSON_POOL],
      selected: [],
      artifacts: [],
      curses: [],
      round: 0,
      loop: 0,
      lp: LESSON_LP,
      stage: "duel",
      lesson: true,
    };
    lesson = {
      script: new Lesson(),
      saved,
      run,
      returnTo: ["duel", "loading"].includes(returnTo) ? "title" : returnTo,
      coach: null,
    };
    lesson.coach = new LessonCoach({
      setPreview,
      exit: () => action("duel-options"),
    });
    state = { ...saved, run };
    coinMilestones.delete(engine);
    coinProgress.delete(engine);
    duelAnimations.delete(engine);
    summonMusic.delete(engine);
    snapshot = startLessonDuel(engine);
    const cues = engine.visuals.splice(0);
    engine.signatureCards = new Set();
    lastLP = [...snapshot.lp];
    lastPhase = snapshot.phase;
    equipSelection = null;
    screen = "duel";
    duelEnding = false;
    preview = LESSON_POOL[0];
    previewLocation = null;
    document.body.classList.add("lesson-predraw");
    render();
    await card.close();
    await lesson?.coach.intro();
    if (!lesson) return;
    engine.visuals = cues;
    await playDuelCues();
    if (!lesson || screen !== "duel") return;
    renderDuel();
    await lesson.coach.tour();
    if (!lesson) return;
    scheduleAI();
  } catch (e) {
    console.error(e);
    card.remove();
    await leaveLesson();
    toast("Tutorial could not start: " + engineErrorText(e, engine));
  } finally {
    busy = false;
  }
}
// The scripted opponent, the prompts the tutorial answers itself, and the guided step for everything else.
function scheduleLesson() {
  const pending = engine?.pending;
  if (screen !== "duel" || !pending || snapshot?.finished) return;
  const owner = engine,
    later = (response, delay) => {
      aiTimer = setTimeout(() => {
        if (
          lesson &&
          engine === owner &&
          engine.pending === pending &&
          screen === "duel"
        )
          respond(response);
      }, delay);
    };
  if (pending.player === 1) {
    lesson.coach.setStep(null);
    try {
      const response = lesson.script.cpu(engine),
        note = lesson.script.cpuNote(engine, response);
      if (note) {
        lesson.coach.card(note).then(() => later(response, 150));
      } else later(response, pending.type === M.SELECT_CHAIN ? 50 : 700);
    } catch (e) {
      toast("Opponent paused: " + e.message);
    }
    return;
  }
  const step = lesson.script.next(engine);
  if (step?.auto) {
    later(step.response, 50);
    return;
  }
  lesson.coach.setStep(step);
}
// Passes a duel phase cue to the tutorial coach so it can show the matching lesson step.
async function lessonPhase(cue) {
  // The cues of a turn play after the duel has moved on, so the turn's owner comes from its own turn cue.
  const info = lesson.script.phase(cue.phase, lesson.turnPlayer ?? 0);
  await lesson.coach.phase(info);
  document.body.classList.remove("lesson-predraw");
}
// Ends the tutorial duel and shows the closing messages for the winner.
async function finishLesson(winner) {
  duelEnding = true;
  clearTimeout(aiTimer);
  lesson.coach.setStep(null);
  renderDuel();
  await finishDuelAnimations(engine);
  if (!lesson) return;
  if (winner === 0) {
    lesson.won = true;
    duelSound("specialsummon", 0.6);
    await duelDelay(300);
  } else await duelFinish(winner);
  if (!lesson) return;
  track(winner === 0 ? "victory" : "defeat");
  const [title, text] = FINISH[winner === 0 ? "win" : "loss"];
  dialog(
    title,
    `<div class="lesson-done"><p>${esc(text)}</p>${btn("Start a run", "lesson-run", "", "primary")}${btn("Back to the menu", "lesson-leave")}</div>`,
    false,
  );
}
// ---- Sandbox duels (survey answers, 2026-11-25; sandbox-setup.js, sandbox.py) ----
// Like the tutorial: while one runs, `sandbox` holds the real saved state and state.run is a stand-in that never reaches
// the backend. No response, result, stat, play time, replay, coin, achievement or cloud save is written.
let sandbox = null;
// Unlocked by the first completed (won) run (user, 2026-11-25).
// The unlock-everything test codes (heartofthecards, touchgrass) open Free Duels too (user testing, 2026-11-25).
// Any run already won counts, nothing to win again (user, 2026-11-25): the profile's run wins (kept from before Run History
// existed) or a completed row in Run History, solo or Tag. Easy runs don't unlock anything. `victories` counts duels won,
// so it is not used.
function sandboxUnlocked() {
  const profile = state.profile || {};
  return (
    Number(profile.wins) > 0 ||
    (profile.won_as || []).length > 0 ||
    (state.history || profile.run_history || []).some(
      (entry) => entry?.result === "complete" && !entry.easy,
    ) ||
    !!profile.unlock_all ||
    !!profile.testing_all_clears
  );
}
// bracket: back from a Free Duels tournament duel, straight to the bracket (sandbox-setup.js openBracket).
async function openSandbox({ bracket = false } = {}) {
  if (sandbox || lesson || tagUI) return;
  screen = "cpu";
  clearTimeout(aiTimer);
  track("duel");
  const hasBundledCPUDecks =
    Object.keys(content.cpuWatchDecks || {}).length > 0 &&
    Object.keys(content.cpuWatchOpponents || {}).length > 0;
  const catalog = hasBundledCPUDecks
    ? {
        cpuWatchDecks: content.cpuWatchDecks,
        cpuWatchOpponents: content.cpuWatchOpponents,
      }
    : await command("cpu-catalog");
  const relics = content.sandboxRelics
    ? {}
    : { sandboxRelics: await command("sandbox-relics") };
  if (screen !== "cpu" || cpuViewer) return;
  // The presenter shows a tournament's CPU matches on the duel screen, as in Watch CPU duel (it also adds the Tournament
  // button to the header).
  useSavedRandomCards();
  cpuViewer = new SandboxSetup({
    root: app,
    content: { ...content, ...catalog, ...relics },
    inspect,
    dialog,
    presenter: watchPresenter,
    prepareRandom: prepareSavedRandom,
    initial: loadSandboxSetup(),
    onDuel: (setup) => {
      cpuViewer?.destroy();
      cpuViewer = null;
      return startSandbox(setup);
    },
    onExit: () => {
      cpuViewer = null;
      go("title");
    },
  });
  if (bracket) cpuViewer.openBracket();
}
// Mod Maker "Test in a duel" (user 2026-12-07): a Free Duel from the scenario the Maker sent with this mod test
// (mod-test-duel.js): turn 3, the chosen hands, fields, relics and LP, Decks of random Level 4 Normal Monsters.
// The same mod version sent again with a new test duel setup (mod-test.js) starts it here, with no restart.
async function restartTestDuel(scenario) {
  if (busy || lesson || tagUI || (!sandbox && screen === "duel")) return false;
  if (modal.open) modal.close();
  if (sandbox) await leaveSandbox("leave");
  await startTestDuel(scenario);
  return true;
}
// Starts a duel from a mod's test scenario (mod-test.js); deckTest scenarios run CPU-vs-CPU in a worker.
async function startTestDuel(scenario) {
  // The Maker's deck builder "Test against…" (mod-deck-test.js): CPU-against-CPU duels in a worker, no duel screen.
  if (scenario.deckTest) {
    const { runDeckTest } = await import("./src/mods/mod-deck-test.js");
    return runDeckTest(scenario.deckTest, [
      ...content.cards,
      ...(content.tokenCards || []),
    ]);
  }
  const { testDuelSetup } = await import("./src/mods/mod-test-duel.js");
  const seed = (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483646) + 1,
    setup = testDuelSetup(
      scenario,
      [...content.cards, ...(content.tokenCards || [])],
      seed,
    );
  const ids = (
      Array.isArray(scenario.characters) ? scenario.characters : []
    ).map(Number),
    seat = (i, fallback) => (content.characters[ids[i]] ? ids[i] : fallback);
  await startSandbox({
    characters: [seat(0, 0), seat(1, 1)],
    decks: [setup.you.deck, setup.opponent.deck],
    relics: [setup.you.relics, setup.opponent.relics],
    allowed: [...new Set([...setup.you.relics, ...setup.opponent.relics])],
    first: 0,
    lp: [setup.you.lp, setup.opponent.lp],
    draw: [0, 0],
    extraPassives: setup.lua,
    modTest: true,
    bothSides: scenario.both === true,
  });
}
// Who stands on the versus card of a free duel. The World Champion's deck (-1) has no character of its own: Yami Yugi's
// portrait and the champion's name, as in the campaign.
function freeDuelSides(setup) {
  const face = (id) =>
    Number(id) < 0
      ? { ...content.characters[0], name: "World Champion" }
      : content.characters[id] ||
        content.cpuWatchOpponents?.[id] ||
        content.characters[0];
  // A Tag Duel's setup seats you, opponent 1, your partner, opponent 2.
  const [you, rival, partner, secondRival] = setup.characters;
  return {
    players: (setup.tag ? [you, partner] : [you]).map(face),
    opponents: (setup.tag ? [rival, secondRival] : [rival]).map(face),
    lp: setup.destiny?.lp || setup.lp || [8000, 8000],
  };
}
// Builds both decks from the sandbox setup and starts that free duel.
async function startSandbox(setup) {
  if (sandbox || lesson || tagUI || busy) return;
  busy = true;
  // A saved deck's randomized cards (My decks): the engine learns them below (prepareEngine). One this device no longer
  // has (its saved deck was deleted after a tournament took it) stays out of the duel.
  useSavedRandomCards();
  {
    const known = (id) => !isRandomId(id) || cardsById.has(Number(id));
    if (
      setup.decks?.some((d) =>
        [...(d.main || []), ...(d.extra || [])].some((id) => !known(id)),
      )
    )
      setup.decks = setup.decks.map((d) => ({
        ...d,
        main: (d.main || []).filter(known),
        extra: (d.extra || []).filter(known),
      }));
    drawInBackground(
      (setup.decks || [])
        .flatMap((d) => [...(d.main || []), ...(d.extra || [])])
        .filter(isRandomId),
    );
  }
  const card = openVersus(freeDuelSides(setup));
  const saved = state;
  try {
    // A Mod Maker test duel (startTestDuel) sets who starts, the LP, the opening hands, the allowed relics and its own Lua.
    const seed =
        (crypto.getRandomValues(new Uint32Array(1))[0] % 2147483646) + 1,
      first =
        setup.first === 0 || setup.first === 1
          ? setup.first
          : crypto.getRandomValues(new Uint8Array(1))[0] & 1;
    // The World Champion's deck (-1) has no character of its own: Yami Yugi's portrait and the champion's name, as in the campaign.
    const [player, opponent] = setup.characters.map(Number),
      seat = (id) => (content.characters[id] ? id : 0);
    const relics = await command("sandbox-setup", {
      relics: setup.relics,
      characters: [seat(player), seat(opponent)],
      decks: setup.decks,
      seed,
      first,
      allowed: setup.allowed || content.sandboxRelics || null,
    });
    if (sandbox || lesson || tagUI) return card.remove();
    // A Tag Duel (free-tag-duel.js; setup seats you, opponent 1, partner, opponent 2) runs on its own Tag engine, and a
    // plain Free Duel never reuses one.
    const tag =
      setup.tag === true &&
      setup.decks.length === 4 &&
      setup.characters.length === 4;
    if (tag || engine instanceof FreeTagDuel) {
      if (engine && !engine.tagFacade)
        try {
          engine.destroy();
        } catch {}
      engine = null;
    }
    // A Mod Maker test duel with both sides yours (hotseat-duel.js) runs on a PvP engine behind a stand-in, as online PvP.
    if (setup.bothSides) {
      if (engine && !engine.tagFacade)
        try {
          engine.destroy();
        } catch {}
      const made = await hotseatEngine(
        [...content.cards, ...content.tokenCards],
        turnSides,
      );
      prepareEngine(made.real);
      engine = made.engine;
    } else if (!engine || engine.tagFacade)
      engine = await new (tag ? FreeTagDuel : MobileDuel)([
        ...content.cards,
        ...content.tokenCards,
      ]).init();
    else engine.destroy();
    if (!setup.bothSides) prepareEngine(engine);
    const run = {
      character: seat(player),
      opponent: seat(opponent),
      encore_active: opponent < 0,
      first_player: first,
      pool: [...setup.decks[0].main, ...setup.decks[0].extra],
      selected: [],
      artifacts: relics.relics[0],
      opponent_relics: relics.relics[1],
      curses: [],
      challenge_level: 0,
      round: 0,
      loop: 0,
      lp: 8000,
      gold: 0,
      stats: {},
      stage: "duel",
      sandbox: true,
    };
    sandbox = {
      saved,
      run,
      setup,
      tag: tag
        ? {
            ids: [
              [player, Number(setup.characters[2])],
              [opponent, Number(setup.characters[3])],
            ],
          }
        : null,
    };
    state = { ...saved, run };
    syncDestinyPerf();
    coinMilestones.delete(engine);
    coinProgress.delete(engine);
    duelAnimations.delete(engine);
    summonMusic.delete(engine);
    const main = shuffleCPUMainDecks(setup.decks, seed);
    const lps = setup.destiny?.lp || setup.lp || [8000, 8000];
    engine.humanSeats = [0];
    autobattlePaused = false;
    duelAutobattled = false;
    const passives =
      relics.passives +
      (setup.destiny?.passives ? "\n" + setup.destiny.passives : "") +
      (setup.extraPassives ? "\n" + setup.extraPassives : "");
    // Each team shares its LP; the relics are the team's (sandbox.py builds them for you and opponent 1).
    const tagName = (id) =>
      (
        content.characters[id] ||
        content.cpuWatchOpponents?.[id] ||
        content.characters[seat(id)]
      )?.name || "CPU";
    snapshot = setup.bothSides
      ? engine.begin({
          main,
          extra: [setup.decks[0].extra, setup.decks[1].extra],
          lp: lps[0],
          enemyLP: lps[1],
          draw: setup.draw?.[0] ?? relics.draw,
          enemyDraw: setup.draw?.[1] ?? relics.enemyDraw,
          seed,
          passives,
          names: [[tagName(player)], [tagName(opponent)]],
        })
      : tag
        ? engine.startTag({
            teams: freeTagTeams(setup.decks, main),
            lp: lps[0],
            enemyLP: lps[1],
            draw: setup.draw?.[0] ?? relics.draw,
            enemyDraw: setup.draw?.[1] ?? relics.enemyDraw,
            seed,
            passives,
            names: sandbox.tag.ids.map((team) => team.map(tagName)),
            mode: "tag",
          })
        : engine.start(
            main[0],
            main[1],
            lps[0],
            lps[1],
            setup.draw?.[0] ?? relics.draw,
            seed,
            setup.decks[0].extra,
            setup.decks[1].extra,
            passives,
            setup.draw?.[1] ?? relics.enemyDraw,
          );
    // Free Duels are never stored as replays, but keep the record in memory so Send a Flag can attach it (MAGIKYLE, Discord
    // 2026-11-28). replays.js saveRecording skips a record marked noStore.
    if (engine.replayRecord) engine.replayRecord.noStore = true;
    engine.signatureCards = duelSignatureMonsters();
    lastLP = [...snapshot.lp];
    lastPhase = snapshot.phase;
    equipSelection = null;
    screen = "duel";
    duelEnding = false;
    preview = run.pool[0];
    previewLocation = null;
    toast(
      first === 1
        ? "Coin toss: tails - opponent starts."
        : "Coin toss: heads - you start.",
    );
    renderOpening();
    await card.close();
    if (snapshot.finished) {
      busy = false;
      await finishSandbox(snapshot.finished.player);
      return;
    }
    // The opening moves (a test duel's set-up, mod-test-duel.js) patch the hand rows as they land (patchHand); the board
    // is drawn again afterwards so no stand-in hand card stays.
    await playDuelCues();
    if (sandbox && screen === "duel") renderDuel();
    scheduleAI();
  } catch (e) {
    console.error("Sandbox duel could not start", e);
    card.remove();
    busy = false;
    if (setup.modDuel) setup.modDuel.error = engineErrorText(e, engine);
    if (sandbox) await leaveSandbox(setup.tournament ? "bracket" : "setup");
    else {
      state = saved;
      if (setup.modDuel)
        returnFromModDuel(
          setup.modDuel,
          duelResult(null, 0, { error: setup.modDuel.error }),
        );
      else if (setup.destiny) await openDuelBets();
      else await openSandbox({ bracket: !!setup.tournament });
    }
    toast("Free Duel could not start: " + engineErrorText(e, engine));
  } finally {
    busy = false;
  }
}
// The board turned to the other side in a test duel where both sides are yours: that side's duelist and relics count as
// "yours" on the screen until it turns back.
function turnSides(seat) {
  const run = state.run;
  if (run?.sandbox) {
    [run.character, run.opponent] = [run.opponent, run.character];
    [run.artifacts, run.opponent_relics] = [run.opponent_relics, run.artifacts];
  }
  lastLP = [...(lastLP || [])].reverse();
  toast(
    seat ? "The opponent acts: you play their side now." : "Back to your side.",
  );
}
// A code mod's page (mod-pages.js) in the game's page frame; and its duels, Free Duels that hand the result back and
// return to the page that started them (or the main menu). Nothing of them is saved.
function renderModPage() {
  if (!drawPage({ app, shell, esc, toast })) go("title");
}
function modDuel(mod, opts) {
  if (sandbox || lesson || tagUI || busy || screen === "duel")
    return Promise.reject(Error("a duel is already running"));
  let setup;
  try {
    setup = duelSetup(opts, {
      has: (id) => !!card(id),
      characters: content.characters.length,
    });
  } catch (error) {
    return Promise.reject(error);
  }
  return new Promise((resolve) => {
    setup.modDuel = {
      mod,
      page: screen === "mod-page" ? currentPage() : null,
      resolve,
    };
    if (modal.open) modal.close();
    void startSandbox(setup);
  });
}
function returnFromModDuel(modDuel, result) {
  if (modDuel.done) return;
  modDuel.done = true;
  try {
    if (modDuel.page) {
      openPage(modDuel.page.mod, modDuel.page.id, modDuel.page.data);
      go("mod-page");
    } else go("title");
  } catch {
    go("title");
  }
  modDuel.resolve(result);
}
// Ends a free duel and shows the result window.
async function finishSandbox(winner) {
  if (duelEnding || !sandbox) return;
  duelEnding = true;
  await waitForInspection();
  clearTimeout(aiTimer);
  await finishDuelAnimations(engine);
  if (!sandbox) return;
  if (isCardWin(snapshot.finished)) {
    removeActions();
    if (modal.open) modal.close();
    engine.visuals = [];
    await playCardWin(snapshot.finished);
  } else if (winner === 0) {
    duelSound("specialsummon", 0.6);
    await duelDelay(1150);
  }
  if (!sandbox) return;
  renderDuel();
  await duelFinish(winner);
  if (!sandbox) return;
  if (sandbox.setup.destiny) {
    const record = sandbox.setup.destiny.record;
    await leaveSandbox("destiny");
    await openDuelBets({ destinyResult: { winner, record } });
    return;
  }
  if (sandbox.setup.modDuel) {
    const modDuel = sandbox.setup.modDuel,
      turns = snapshot?.turn || 0;
    await leaveSandbox("mod");
    returnFromModDuel(modDuel, duelResult(winner, turns));
    return;
  }
  if (winner !== 0) track("defeat");
  // A Free Duels tournament duel: the result goes on the saved bracket, and the window leads back to it.
  if (sandbox.setup.tournament) {
    const name = (e) =>
        tournamentEntryName(
          {
            ...content,
            characters: { ...content.characters, ...content.cpuWatchOpponents },
          },
          e,
        ),
      lines = recordFreeTournamentDuel(
        sandbox.setup.tournament,
        winner,
        snapshot?.finished,
        name,
      );
    await creditFreeTournamentDuel(winner);
    if (!sandbox) return;
    dialog(
      winner === 0 ? "Victory" : winner === 1 ? "Defeat" : "Draw",
      `<div class="lesson-done sandbox-done">${lines.map((l) => `<p>${esc(l)}</p>`).join("")}${btn("Back to the bracket", "sandbox-bracket", "", "primary")}${btn("Main menu", "sandbox-leave")}</div>`,
      false,
    );
    return;
  }
  dialog(
    winner === 0 ? "Victory" : winner === 1 ? "Defeat" : "Draw",
    `<div class="lesson-done sandbox-done"><p>Free Duel · Nothing was saved.</p>${btn("Rematch", "sandbox-rematch", "", "primary")}${btn("Change setup", "sandbox-setup")}${btn("Main menu", "sandbox-leave")}</div>`,
    false,
  );
}
// A Free Duels tournament duel the player played counts toward achievements (user, Dec 14: "make it so that tournament
// mode unlocks achievements"): the backend credits its per-duel ones (character_progression.free_tournament_duel, nothing
// in cheat mode). New card sleeves toast as after any command; completed achievements follow (notices). Ordinary Free
// Duels and watched CPU duels never send it. A failure only skips the credit.
async function creditFreeTournamentDuel(winner) {
  try {
    await command("free-tournament-duel", {
      won: winner === 0,
      lp: snapshot?.lp?.[0] ?? 0,
      events: engine.summary(),
      main: [...(sandbox.setup.decks?.[0]?.main || [])],
      opponent: Number(sandbox.setup.characters?.[1]),
    });
    await notices();
  } catch (error) {
    console.warn("Free Duels tournament achievements", error);
  }
}
// A Free Duels tournament's turn limit (cpu-tournament.js turnLimitResult): once the duel would go past that turn it ends,
// more LP wins and equal LP is a draw (played again). The player is seat 0, so the result reads as finishSandbox's winner.
function freeTurnLimit() {
  const limit = sandbox?.setup?.tournament?.turnLimit;
  if (!limit || !snapshot || snapshot.finished) return;
  const r = turnLimitResult(snapshot, limit);
  if (r) snapshot = { ...snapshot, finished: r };
}
// Puts the real state back; next is 'leave' (main menu), 'setup', 'rematch' or 'bracket' (a tournament duel).
async function leaveSandbox(next = "leave") {
  const session = sandbox;
  if (!session) return;
  sandbox = null;
  syncDestinyPerf();
  clearTimeout(aiTimer);
  removeActions();
  document
    .querySelectorAll(
      ".float-lp,.moving-card,.attack-beam,.duel-cue,.coin-toss,.dice-toss,.action-pop",
    )
    .forEach((el) => el.remove());
  state = session.saved;
  try {
    engine?.destroy();
  } catch {}
  if (engine instanceof FreeTagDuel) engine = null;
  snapshot = null;
  duelEnding = false;
  busy = false;
  preview = 0;
  previewLocation = null;
  clearInterval(backgroundAnimationTimer);
  backgroundAnimationTimer = null;
  // A Destiny Duel goes back to Shadow Betting (with its result from finishSandbox, or, left unfinished, the stake refunded).
  if (session.setup.destiny) {
    if (next !== "destiny") await openDuelBets();
    return;
  }
  // A mod's duel left before its end (or that could not start) hands back winner null.
  if (session.setup.modDuel) {
    if (next === "rematch") return startSandbox(session.setup);
    if (next !== "mod")
      returnFromModDuel(
        session.setup.modDuel,
        duelResult(null, 0, {
          left: !session.setup.modDuel.error,
          ...(session.setup.modDuel.error
            ? { error: session.setup.modDuel.error }
            : {}),
        }),
      );
    return;
  }
  if (next === "rematch") return startSandbox(session.setup);
  if (next === "setup") return openSandbox();
  if (next === "bracket") return openSandbox({ bracket: true });
  go("title");
}
// Puts the real state back. Nothing from the tutorial was saved, so there is nothing to undo.
async function leaveLesson(next = null) {
  const tutorial = lesson;
  if (!tutorial) return;
  lesson = null;
  clearTimeout(aiTimer);
  tutorial.coach?.destroy();
  document.body.classList.remove("lesson-predraw");
  document
    .querySelectorAll(
      ".float-lp,.moving-card,.attack-beam,.duel-cue,.coin-toss,.dice-toss,.action-pop",
    )
    .forEach((el) => el.remove());
  state = tutorial.saved;
  if (tutorial.won) void command("sleeve-mark", "tutorial");
  try {
    engine?.destroy();
  } catch {}
  snapshot = null;
  duelEnding = false;
  busy = false;
  preview = 0;
  previewLocation = null;
  clearInterval(backgroundAnimationTimer);
  backgroundAnimationTimer = null;
  go(
    next ||
      (tutorial.returnTo === "characters" ? "title" : tutorial.returnTo) ||
      "title",
  );
}

// Copycat Mirror (relics_dec10_b): the relic it copies is chosen once the opponent is picked, just before the Duel loads
// (user, Dec 11: "let it make you choose after you select your opponent before the duel starts"). Solo and Tag (tag-ui
// ready) both wait here; the copycat-pick click sends 'relic-card' and closes the window.
async function askCopycat(run) {
  const choice = pendingCopycatChoice(run);
  if (!choice) return;
  if (modal.open)
    await new Promise((resolve) =>
      modal.addEventListener("close", resolve, { once: true }),
    );
  dialog(
    content.artifacts?.copycat_mirror?.[0] || "Copycat Mirror",
    copycatChoiceMarkup(content, choice, { relicImage, relicArtwork, btn }),
    false,
  );
  modal.dataset.goldenRequired = "true";
  modal.querySelector("[data-do=close]")?.remove();
  await new Promise((resolve) =>
    modal.addEventListener("close", resolve, { once: true }),
  );
}
// Opens the versus card (duel-loading.js) over an empty loading page; the duel loads behind it.
function openVersus(options) {
  app.innerHTML = '<section class="loading"></section>';
  return openDuelCard({ sound: duelSound, ...options });
}
// A duelist of the campaign for the versus card, with the Ultimate Collector tag where the opponent screen shows it.
const versusFace = (run, id) => ({
  ...content.characters[id],
  collector: !!run.fallen_routes?.[id],
});
// Which duel of the run it is, as the opponent screen's title says it.
const duelLabel = (run) =>
  `Loop ${(run.loop || 0) + 1} · Duel ${(run.round || 0) + 1} / ${runLength(run)}`;
// Starts (or resumes) the run's duel: shows the versus card, creates the engine, applies relics and draws the board.
async function startDuel(resume = false, opponent = null) {
  if (!resume) await askCopycat(state.run);
  busy = true;
  const rival = resume ? state.run.opponent : opponent,
    resumed = resume && state.run.mobile_duel;
  const card = openVersus({
    players: [versusFace(state.run, state.run.character)],
    opponents: [versusFace(state.run, rival)],
    lp: resumed ? [resumed.lp, resumed.enemyLP] : null,
    label: duelLabel(state.run),
    entrance: !resume,
    active: () => screen === "routes" || screen === "ending",
  });
  try {
    if (!resume) {
      resetChainMode();
      await command("choose", opponent);
      await command("begin");
      card.showLP([state.run.mobile_duel.lp, state.run.mobile_duel.enemyLP]);
      warmOpponents([state.run.opponent]);
      warmDeckArt(
        [
          ...(state.run.mobile_duel?.enemy || []),
          ...(state.run.mobile_duel?.enemyExtra || []),
        ].slice(0, 80),
      );
    }
    warmCutOuts([
      ...(state.run.mobile_duel?.enemy || []),
      ...(state.run.mobile_duel?.enemyExtra || []),
      ...(state.run.selected || []).map((index) => state.run.pool[index]),
    ]);

    if (!engine)
      engine = await new MobileDuel([
        ...content.cards,
        ...content.tokenCards,
      ]).init();
    else engine.destroy();
    prepareEngine(engine);
    const saved = state.run.mobile_duel;
    if (!saved) throw Error("No resumable mobile duel.");

    coinMilestones.delete(engine);
    coinProgress.delete(engine);
    duelAnimations.delete(engine);
    if (!resume) summonMusic.delete(engine);
    engine.humanSeats = [0];
    autobattlePaused = false;
    duelAutobattled = !!saved.autobattled;
    // Starting the core holds the page for a moment: not while the duelists are still coming in.
    await card.entered();
    snapshot = engine.start(
      saved.deck,
      saved.enemy,
      saved.lp,
      saved.enemyLP,
      saved.draw,
      saved.seed,
      saved.extra,
      saved.enemyExtra,
      saved.passives,
      saved.enemyDraw ?? 5,
      null,
      saved.rules ?? null,
    );
    if (engine.replayRecord)
      engine.replayRecord.meta = {
        started_at: state.run.started_at,
        character: state.run.character,
        loop: (state.run.loop || 0) + 1,
        duel: (state.run.round || 0) + 1,
        opponent: state.run.duel?.opponent ?? state.run.opponent,
      };
    if (duelAutobattled) markAutobattled();

    if (resume)
      for (const response of saved.responses)
        snapshot = engine.respond(decode(response));

    engine.signatureCards = duelSignatureMonsters();
    lastLP = [...snapshot.lp];
    lastPhase = snapshot.phase;
    equipSelection = null;
    await card.ready();
    screen = "duel";
    duelEnding = false;
    // A card in your hand, never just the first one you own (itch.io, 2026-12-31: a card nobody had drawn was shown).
    preview = snapshot.players[0].hand[0]?.code ?? 0;
    previewLocation = null;
    if (resume) {
      engine.visuals = [];
      render();
    } else renderOpening();
    await card.close();
    // The session's first finisher banner finds its styles and letters drawn (perf pass, 2026-12-26).
    juice.prewarmFinisher();
    if (!resume)
      toast(
        state.run.first_player === 1
          ? "Coin toss: tails - opponent starts."
          : "Coin toss: heads - you start.",
      );
    if (!resume) modDuelStartLine(content, state.run);
    if (resume) await updateCoinMilestones(true);
    if (snapshot.finished) {
      await completeDuel(snapshot.finished.player);
      return;
    }
    await playDuelCues();
    if (!resume && screen === "duel") renderDuel();
    scheduleAI();
  } catch (e) {
    // Discord 2026-11-12 (boblogin80, iPhone): "Duel could not start: undefined" kept coming back. The thrown value was not
    // an Error, so show what it was, and once the duel exists on the backend, try again on a fresh engine before giving up.
    // Discord Dec 9 (Chris, iPhone): a WebAssembly.Exception has no message ("[object WebAssembly.Exception]"); say what the
    // core was doing, and retry on a fresh core instance, since the shared one may be broken after it.
    // itch Dec 10 (Bunchielover, iPhone): keep the core after a WebAssembly.Exception (only a trap drops it, see isCoreTrap) and
    // allow two retries for core errors, since the same core got through on the third try before 0.2.56.
    const message = engineErrorText(e, engine);
    if (isCoreTrap(e)) dropSharedCore();
    if (startDuelRetries < (isCoreCrash(e) ? 2 : 1) && state.run?.mobile_duel) {
      startDuelRetries++;
      try {
        engine?.destroy?.();
      } catch {}
      engine = null;
      busy = false;
      try {
        return await startDuel(true);
      } finally {
        startDuelRetries--;
      }
    }
    console.error("Duel could not start", e);
    card.remove();
    toast("Duel could not start: " + message);
    screen = "routes";
    render();
  } finally {
    busy = false;
  }
}
let startDuelRetries = 0;

// BigInt-safe copy for JSON: bigints become "123n" strings (engine values are 64-bit).
const encode = (x) =>
  JSON.parse(
    JSON.stringify(x, (_name, value) =>
      typeof value === "bigint" ? value + "n" : value,
    ),
  );

// Undoes encode(): "123n" strings become BigInt again.
const decode = (x) =>
  JSON.parse(JSON.stringify(x), (_name, value) =>
    typeof value === "string" && /^\d+n$/.test(value)
      ? BigInt(value.slice(0, -1))
      : value,
  );

let equipSelection = null;

// Marks the monster an equip card selection would attach to (.equip-target-marker).
function decorateEquipTarget() {
  document
    .querySelectorAll(".equip-target-marker")
    .forEach((el) => el.remove());

  // Call of the Haunted and other card-target links (Discord Dec 19): one core query for the tapped Spell/Trap only.
  const target = equippedTarget(snapshot, equipSelection, (c) =>
    engine?.queriedTargets?.(c),
  );
  if (!target) return;

  const zone = document.querySelector(
    `[data-zone="${target.controller},${target.location},${target.sequence}"]`,
  );
  if (!zone) return;

  const marker = document.createElement("span");
  marker.className = "equip-target-marker";
  marker.setAttribute("role", "img");
  marker.setAttribute("aria-label", "Equipped to this card");
  marker.title = "Equipped to this card";
  zone.append(marker);
}

// Capture inspection taps without consuming normal card actions or target selection.
// Equip-target selection: remembers the chosen monster and shows its marker.

function selectEquipMarker(event) {
  if (
    (event.type === "click" ? event.detail !== 0 : event.button !== 0) ||
    screen !== "duel"
  )
    return;

  const el = event.target.closest(
    ".mat [data-zone],.hand button,.enemy-hand button,[data-inspect],[data-pile]",
  );
  if (!el) return;

  const address = el.dataset.zone?.split(",").map(Number);

  equipSelection =
    address && el.dataset.code
      ? {
          controller: address[0],
          location: address[1],
          sequence: address[2],
          code: Number(el.dataset.code),
        }
      : null;

  decorateEquipTarget();
}

// Equip target markers are selected on press and click (capture phase, before other handlers).
document.addEventListener("pointerdown", selectEquipMarker, true);

document.addEventListener("click", selectEquipMarker, true);

// Closes the small action popup (Summon / Set / Activate ...) next to a card, if one is open.
function removeActions() {
  document.querySelector(".action-pop")?.remove();
  lockReactionControls(false);
  lowerHandCard();
}

// Capture the tap before any field/control handler can stop propagation.
// Do not consume it: phase buttons and other controls still work on that tap.
// A press anywhere outside the action popup closes it.

document.addEventListener(
  "pointerdown",
  (e) => {
    const pop = document.querySelector(".action-pop");
    if (!pop || e.composedPath().includes(pop)) return;
    // The effect chooser stays open over its greyed-out ✓ and ✕, and a right-click presses its Cancel (contextmenu below):
    // closing it here would give the same click a live ✕.
    if (
      pop.classList.contains("effect-chooser") &&
      (e.button === 2 || e.target.closest?.(".reaction-buttons"))
    )
      return;
    removeActions();
  },
  true,
);

// The menu of the leftmost hand card opens over the Fusion Deck: a second tap on Summon or Set, just after the first closed
// the menu, opened that pile (Discord Dec 27, WhiteTetsu).
const MENU_SECOND_TAP_MS = 400;
let menuTapAt = -Infinity;
document.addEventListener(
  "click",
  (e) => {
    if (e.target.closest?.(".action-pop")) menuTapAt = performance.now();
  },
  true,
);
const isMenuSecondTap = () =>
  performance.now() - menuTapAt < MENU_SECOND_TAP_MS;

// The engine's legal actions for the card at (player, loc, seq, code): summons, sets, activations, attacks.
function legalCardActions(player, loc, seq, code) {
  const pending = engine.pending;
  if (pending?.player !== 0) return [];
  // flag Dec 15 (cd6f0968): an effect either player can activate (Mausoleum of the Emperor, EFFECT_FLAG_BOTH_SIDE) is listed on the
  // card's controller's side, so on your opponent's field it was never offered. Only command prompts list such a card.
  if (
    player !== 0 &&
    pending.type !== M.SELECT_IDLECMD &&
    pending.type !== M.SELECT_BATTLECMD
  )
    return [];
  if (pending.type === M.SELECT_CHAIN && engine.player !== 0)
    return reactionChoices(pending, true)
      .filter(
        (x) =>
          x.choice.code === code &&
          (x.source?.controller ?? x.source?.player) === player &&
          x.source?.location === loc &&
          x.source?.sequence === seq,
      )
      .map((x) => ({ ...x.choice, index: x.index }));
  // Only command prompts tie choices to field cards; skip building every other prompt's choices
  // (a card-name prompt lists the whole card pool) once per zone on each render.
  if (pending.type !== M.SELECT_IDLECMD && pending.type !== M.SELECT_BATTLECMD)
    return [];
  if (loc === L.EXTRA && seq >= 1000)
    return riteSummons(pending, seq - 1000, code);

  const lists =
    pending.type === M.SELECT_IDLECMD
      ? {
          [I.SELECT_SUMMON]: pending.summons,
          [I.SELECT_SPECIAL_SUMMON]: pending.special_summons,
          [I.SELECT_MONSTER_SET]: pending.monster_sets,
          [I.SELECT_SPELL_SET]: pending.spell_sets,
          [I.SELECT_ACTIVATE]: pending.activates,
          [I.SELECT_POS_CHANGE]: pending.pos_changes,
        }
      : pending.type === M.SELECT_BATTLECMD
        ? {
            [B.SELECT_BATTLE]: pending.attacks,
            [B.SELECT_CHAIN]: pending.chains,
          }
        : {};

  return engine.choices(pending).filter((a) => {
    const entry = lists[a.response.action]?.[a.response.index];
    if (
      !entry ||
      entry.location !== loc ||
      entry.sequence !== seq ||
      (entry.controller ?? entry.player ?? 0) !== player
    )
      return false;
    return (
      a.code === code ||
      (pending.type === M.SELECT_BATTLECMD &&
        a.response.action === B.SELECT_BATTLE)
    );
  });
}

// Unbound Rite (user, 2026-12-15: "make it work like contact fusions where you can click special summon in the extra deck"):
// each of Thousand-Hand Rite's Extra Deck cards (riteExtra: sequence 1000 + its place in engine.riteVault) has a Ritual
// Summon of its own, an Ignition Effect the core lists with that card's code at location 0 and the "Ritual Summon"
// description (relics_dec9b.rite_vault_summon). Copies of one card are alike, so the nth copy takes the nth entry.
const RITE_SUMMON_DESC = 1171;
const riteSummonEntries = (m) =>
  m?.player === 0 && m.type === M.SELECT_IDLECMD
    ? (m.activates || [])
        .map((c, index) => ({ c, index }))
        .filter(
          (x) =>
            x.c.location === 0 &&
            Number(x.c.description) === RITE_SUMMON_DESC &&
            engine?.riteVault?.[0]?.includes(Number(x.c.code)),
        )
    : [];
function riteSummons(m, i, code) {
  const vault = engine?.riteVault?.[0] || [];
  if (vault[i] !== code) return [];
  const hit = riteSummonEntries(m).filter((x) => x.c.code === code)[
    vault.slice(0, i).filter((x) => x === code).length
  ];
  return hit
    ? [
        {
          label: "Ritual Summon · " + engine.name(code),
          response: {
            type: R.SELECT_IDLECMD,
            action: I.SELECT_ACTIVATE,
            index: hit.index,
          },
          code,
        },
      ]
    : [];
}

// Tapping an opponent's card during a chain prompt answers with its activation when that is the one legal choice.
function tapActivateOpponentChain(player, loc, seq, code) {
  const pending = engine?.pending;
  if (
    player !== 0 ||
    engine?.player === 0 ||
    pending?.player !== 0 ||
    pending.type !== M.SELECT_CHAIN ||
    pending.forced ||
    offerChain(pending) ||
    busy
  )
    return false;
  const matches = legalCardActions(player, loc, seq, code);
  if (!matches.length) return false;
  clearTimeout(aiTimer);
  clearTimeout(manualChainTimer);
  manualChainTimer = 0;
  manualChainPrompt = null;
  heldChainPrompt = pending;
  setPreview(code, { dataset: { zone: [player, loc, seq].join(",") } });
  chooseReaction(matches.map((a) => a.index));
  return true;
}

// "Why can't I?" (2026-11-14): a Spell/Trap in hand or Set with no Activate gets a greyed Activate that explains why
// (activation-reasons.js; it replaces the Trapbound Idol cost note from flag f237e2b0). Read-only, computed on open.
function activationReason(player, loc, seq, code) {
  if (player !== 0 || !engine || !snapshot || engine.finished) return "";
  const cardInfo = card(code),
    spellCard = loc === L.SZONE ? snapshot.players[0]?.spells?.[seq] : null,
    self = snapshot.players[0] || {};
  const setTurnException =
    !!(spellCard?.status & 0x10) &&
    [...(self.spells || []), ...(self.monsters || [])].some(
      (x) =>
        x &&
        x.position & POS_FACEUP &&
        SET_TURN_TEXT.test(card(x.code)?.desc || ""),
    );
  return activationBlock({
    setTurnException,
    type: cardInfo?.data?.type ?? engine.cards?.get?.(code)?.data?.type,
    desc: cardInfo?.desc,
    loc,
    seq,
    faceDown: !!spellCard && !(spellCard.position & POS_FACEUP),
    status: spellCard?.status,
    pending: engine.pending,
    turnPlayer: engine.player,
    phase: engine.phase,
    lp: snapshot.lp?.[0] ?? engine.lp?.[0],
    spells: snapshot.players[0]?.spells,
    modifiers: engine.aiModifiers,
    relicName: (key) => content.artifacts?.[key]?.[0],
    relicText: (k) => content.artifacts?.[k]?.[2],
    curseName: (key) => content.curses?.[key]?.[0],
    M,
    L,
  });
}
// flag Dec 9 (c26c782639): the same greyed button for a monster of yours that cannot attack now (attackBlock).
function attackReason(player, loc, seq) {
  if (
    player !== 0 ||
    loc !== L.MZONE ||
    !engine ||
    !snapshot ||
    engine.finished
  )
    return "";
  return attackBlock({
    loc,
    seq,
    position: snapshot.players[0]?.monsters?.[seq]?.position,
    pending: engine.pending,
    opponentMonsters: (snapshot.players[1]?.monsters || []).filter(Boolean)
      .length,
    blockers: [
      ...new Set(
        [0, 1]
          .flatMap((p) => [
            ...(snapshot.players[p]?.monsters || []),
            ...(snapshot.players[p]?.spells || []),
          ])
          .filter((x) => x && x.position & 5 && !x.masked)
          .map((x) => card(x.code))
          .filter((c) => c && ATTACK_BLOCK_TEXT.test(c.desc || ""))
          .map((c) => c.name),
      ),
    ],
    modifiers: engine.aiModifiers,
    relicName: (key) => content.artifacts?.[key]?.[0],
    relicText: (key) => content.artifacts?.[key]?.[2],
    M,
    L,
  });
}
// Adds a disabled "Activate" button to the popup, with the reason it cannot be used (see activationReason).
function greyedActivate(pop, reason, el, label = "Activate") {
  const b = document.createElement("button");
  b.textContent = label;
  b.className = "greyed";
  b.setAttribute("aria-disabled", "true");
  // Never responds to the engine: the tap only shows the reason under the button.
  b.onclick = (e) => {
    e.stopPropagation();
    let note = pop.querySelector(".action-note");
    if (!note) {
      note = document.createElement("p");
      note.className = "action-note";
      note.setAttribute("aria-live", "polite");
      b.after(note);
    }
    note.textContent = reason;
    if (el.isConnected)
      pop.style.top =
        Math.max(4, pageRect(el).top - pop.offsetHeight - 8) + "px";
  };
  return b;
}
// The effect chooser (Thronior, Discord 2026-11-29): a card's activations behind one Activate, each with its name and
// its own text. effect-chooser.js finds the text (the card's, a randomized card's generated text, or the card or relic
// that gave the effect). Built on the tap only, as an action pop: taps outside, B, the D-pad and number keys work as there.
function isActivationChoice(a) {
  const response = a?.response || {};
  return response.type === R.SELECT_CHAIN
    ? Number.isInteger(response.index) && response.index >= 0
    : response.type === R.SELECT_IDLECMD
      ? response.action === I.SELECT_ACTIVATE
      : response.type === R.SELECT_BATTLECMD &&
        response.action === B.SELECT_CHAIN;
}
// The effect text the engine gives for an activation choice (chain selection or idle command), or undefined.
function activationDescription(a, pending = engine?.pending) {
  const response = a?.response || {};
  if (!pending) return null;
  if (response.type === R.SELECT_CHAIN)
    return pending.selects?.[response.index]?.description;
  if (response.type === R.SELECT_IDLECMD)
    return pending.activates?.[response.index]?.description;
  if (response.type === R.SELECT_BATTLECMD)
    return pending.chains?.[response.index]?.description;
  return null;
}
// Context (active relics) passed to the effect chooser so it can label effects in the player's words.
function chooserContext(code) {
  const mine = engine?.aiModifiers?.activeRelics?.[0],
    relic = (key) => {
      const x = content.artifacts?.[key];
      return x?.[0] && x[2] ? { key: key, name: x[0], text: x[2] } : null;
    };
  const relics = (mine || []).map(relic).filter(Boolean);
  // Which of your relics gave an effect with this description (passives.py grant marks, duel.js relicGrants); unknown
  // (no grant list, as in an older replay) leaves granted out, and the chooser then names no relic at all.
  const grants = engine?.relicGrants,
    granted = grants
      ? (d) =>
          (grants[String(d ?? "")] || [])
            .filter((k) => !mine || mine.includes(k))
            .map(relic)
            .filter(Boolean)
      : undefined;
  // Card data from the game's card list, else from the duel engine's own table.
  const known = (code) => card(code) || engine?.cards?.get?.(code);
  // Other languages: the card's localized text (i18n card data) and the relic's translated text, used part by part
  // when they split into as many parts as the English text.
  return {
    code,
    relics,
    granted,
    name: (code) => known(code)?.name || "",
    text: (code) => known(code)?.desc || "",
    // Literal type bits (1: TYPE_MONSTER, 0x400: TYPE_UNION): tests run this object without the module's constants.
    spellTrap: (code) => !(Number(known(code)?.data?.type) & 1),
    describe: (description) => engine?.description?.(description) || "",
    isSystem: (key) => key in systemStrings,
    hasCard: (code) => !!known(code),
    script: (code) =>
      engine?.scripts ? engine.scripts[`c${code}.lua`] || "" : null,
    randomized: (code) => !!known(code)?.randomized,
    effectTexts: (code) => known(code)?.randomized?.effect_texts || null,
    alias: (code) => Number(engine?.data?.[code]?.alias) || 0,
    union: (code) => !!(Number(known(code)?.data?.type) & 0x400),
    localText: (code) => {
      const found = known(code);
      return found && !found.randomized
        ? localCardText(found)?.desc || null
        : null;
    },
    localRelic: (text) => {
      const translated = tr(text);
      return translated && translated !== text ? translated : null;
    },
    facts: (code) => {
      const found = known(code);
      return {
        race: found?.race || "",
        attribute: found?.attribute || "",
        level: Number(found?.level) || 0,
        type: found?.type || "",
      };
    },
  };
}
// clientMode 2: a control change ending in the End Phase (Change of Heart), not an effect of the card (effect-chooser.js).
function effectChooserEntries(acts, code) {
  const m = engine?.pending;
  return effectChoices(
    acts.map((a) => ({
      description: activationDescription(a, m),
      idle: a?.response?.type === R.SELECT_IDLECMD,
      clientMode:
        a?.response?.type === R.SELECT_CHAIN
          ? m?.selects?.[a.response.index]?.client_mode
          : 0,
    })),
    chooserContext(code),
  );
}
// A Special Summon with 2+ procedures (its own condition, Dragon Lord's Decree ...): the core asks which with a
// SELECT_OPTION of their descriptions. stageChoice remembers the card; that window then explains each condition.
let summonProcedure = null;
// Summon procedures a monster offers (its own condition, or granted by another card) for the chooser.
function procedureOptions(pending) {
  const procedure = summonProcedure;
  if (pending?.type !== M.SELECT_OPTION || pending.player !== 0) return null;
  // Forgotten with a reload: two Fusion Summon relics were only "Effect 1" and "Effect 2" (SimonAAU, Discord Dec 30).
  if (!procedure) return relicSummonWays(pending.options, chooserContext(0));
  if (procedure.turn !== engine?.turn) return null;
  // In Tag Duel every redraw brings a new prompt object, so the prompt is known by its key. The menu can list the card
  // more often than there are ways (one the core drops on asking), so the numbers are not compared (flag Dec 29, 1b982224).
  procedure.prompt ??= promptKey();
  if (procedure.prompt !== promptKey()) return null;
  return (procedure.info ||= procedureChoices(
    pending.options,
    chooserContext(procedure.code),
  ));
}
// The core's option question while a card resolves ("Activate 1 of these effects", Mooyan Curry's player, a Monster/
// Spell/Trap call): each option with the card text it stands for, word for word (optionChoices; user 2026-12-10: "make
// sure that effects that activate and let you choose between two or more effects actually also show what the effects are
// you are choosing between"). Yes/No, Normal-or-Tribute and coin calls explain themselves and keep their own buttons.
// Worked out once per question, when the prompt is drawn.
let optionMemo = null;
// Describes a SELECT_OPTION prompt (several effects to choose from) as chooser entries; null if it is not one.
function optionInfo(pending) {
  if (
    pending?.type !== M.SELECT_OPTION ||
    !pending.options?.length ||
    yesNoOption(pending) ||
    summonWayChoice(pending) ||
    isCoinCall(
      pending.options.map((description) => engine.description(description)),
    )
  )
    return null;
  if (optionMemo?.m !== pending) {
    // Outside a chain the forced-source hint names the card (prompt-sources.js).
    const code =
      Number(
        engine.resolvingChain || engine.forcedSource || engine.effect?.code,
      ) || 0;
    optionMemo = {
      m: pending,
      code,
      info: optionChoices(pending.options, chooserContext(code)),
    };
  }
  return optionMemo.info;
}
// Each way by name (prompt-sources.js rule 3 names an extra Normal Summon and a procedure's card), with the relic
// that gave it.
function summonWayLabel(v) {
  const set = !!engine.summonAsk?.set;
  if (Number(v) === 1) return set ? "Set" : "Normal Summon";
  const said = String(engine.description(v) || "")
      .trim()
      .replace(/\?$/, ""),
    relics = chooserContext(engine.summonAsk?.code || 0).granted?.(v) || [];
  const head = /^Use your additional Normal Summon$/i.test(said)
    ? set
      ? "Additional Set"
      : "Additional Normal Summon"
    : said || (set ? "Set (another way)" : "Normal Summon (another way)");
  return (
    head + (relics.length ? ` (${relics.map((r) => r.name).join(", ")})` : "")
  );
}
// The text of the relic that gives this way to Summon; empty for the card's own Normal Summon.
const summonWayText = (v) => {
  const context = chooserContext(engine.summonAsk?.code || 0);
  return (context.granted?.(v) || [])
    .map((relic) => context.localRelic(relic.text) || relic.text)
    .join("\n");
};
// The effect behind each way to Summon, under the buttons, which show only names (user, 2027-01-01). All texts share one
// place, so nothing moves; CSS shows the one of the button under the mouse, focused or tapped (.way-texts).
const wayTexts = (texts) =>
  texts.some(Boolean)
    ? `<div class="way-texts" aria-live="polite">${texts.map((text) => `<p>${esc(text)}</p>`).join("")}</div>`
    : "";
// Button label of one option: its heading and the card it comes from.
const optionLabel = (x, i) =>
  `<b>${esc(x.head || `Effect ${i + 1}`)}</b>${x.source ? `<small>${esc(`From ${x.source}`)}</small>` : ""}${x.text ? `<span>${esc(x.text)}</span>` : ""}`;
// The relic or card that gives each procedure is the button's heading (Alius, Discord Dec 18: "show the relic or card
// name on the buttons"; user, Dec 19: yes); the card's own condition says so. Only the name, not the rules (user, Dec 28),
// except for choices with the same name: those add where their materials come from, or else their text.
const procedureName = (x) =>
  x.own ? "Its own condition" : x.source || "Granted by another card or relic";
const procedureLabel = (x, all) => {
  const name = procedureName(x),
    alike = all.filter((other) => procedureName(other) === name),
    places = new Set(alike.map((other) => other.place).filter(Boolean));
  const detail =
    alike.length < 2
      ? ""
      : places.size === alike.length
        ? `<small>${esc(x.place)}</small>`
        : x.text && `<span>${esc(x.text)}</span>`;
  return `${relicIcon(x.relic)}<b>${esc(name)}</b>${detail || ""}`;
};
// The small picture of the relic with this key, for a button; empty when no relic gives the choice.
const relicIcon = (key) => {
  const art = key && content.artifactInfo?.[key]?.art;
  return art ? relicIconArt(art, 'data-relic-icon loading="lazy"') : "";
};
// Opens the effect chooser popup for a card with more than one possible effect or procedure.
function openEffectChooser(acts, code, where) {
  removeActions();
  const key = promptKey(),
    info = effectChooserEntries(acts, code),
    numbers = info.map((x) => x.number),
    unique = new Set(numbers).size === numbers.length;
  const pop = document.createElement("div");
  pop.className =
    "action-pop effect-chooser" + (acts.length > 6 ? " many-effects" : "");
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Choose effect");
  const title = document.createElement("p");
  title.className = "effect-chooser-title";
  title.textContent = "Choose effect";
  pop.append(title);
  for (const [i, a] of acts.entries()) {
    const x = info[i],
      b = document.createElement("button");
    b.className = "effect-choice";
    b.dataset.act = a.response.type + ":" + a.response.action;
    const head = document.createElement("b");
    head.textContent = x.head || `Effect ${unique ? x.number : i + 1}`;
    b.append(head);
    if (x.source) {
      const source = document.createElement("small");
      source.textContent = `From ${x.source}`;
      b.append(source);
    }
    if (x.text) {
      const text = document.createElement("span");
      text.textContent = x.text;
      b.append(text);
    }
    b.onclick = (e) => {
      e.stopPropagation();
      removeActions();
      if (promptKey() === key) stageChoice(a.response, a.label, code, where);
    };
    pop.append(b);
  }
  const cancel = document.createElement("button");
  cancel.className = "effect-chooser-cancel";
  cancel.textContent = "Cancel";
  cancel.onclick = (e) => {
    e.stopPropagation();
    removeActions();
  };
  pop.append(cancel);
  document.body.append(pop);
  lockReactionControls(true);
  if (where?.controller === 0 && where.location === L.HAND)
    raiseHandCard(app.querySelector(`.hand > [data-hand="${where.sequence}"]`));
  pop.style.left = Math.max(3, (pageWidth() - pop.offsetWidth) / 2) + "px";
  pop.style.top = Math.max(4, (pageHeight() - pop.offsetHeight) / 2) + "px";
  lesson?.coach.sync();
  return pop;
}
// Tap on a card in a duel: previews it and opens the popup of what can be done with it.
function showCardActions(el, player, loc, seq, code) {
  setPreview(code, el);
  removeActions();
  const choices = busy ? [] : legalCardActions(player, loc, seq, code);
  // Spells and Traps list Activate first, like Summon for monsters (Kuroda, Discord 2026-11-09).
  if (
    !(
      Number(card(code)?.data?.type ?? engine?.cards?.get?.(code)?.data?.type) &
      1
    )
  )
    choices.sort(
      (a, b) =>
        (b.response.action === I.SELECT_ACTIVATE) -
        (a.response.action === I.SELECT_ACTIVATE),
    );
  const pop = document.createElement("div");
  pop.className = "action-pop";

  // Two effects of one card (a Union's unequip and its own effect, flag def16c3d 2026-11-28) both said "Activate": each
  // repeated button names its effect instead, when the card gives that effect a name.
  const heads = choices.map((a) => a.label.split(" · ")[0]),
    effectName = (a) => a.label.split(" — ").slice(1).join(" — ");
  // 2+ effects that can be activated now share one Activate, which opens the effect chooser (Thronior, Discord
  // 2026-11-29); a single effect keeps its direct Activate.
  const acts = choices.filter(isActivationChoice),
    where = { controller: player, location: loc, sequence: seq };
  // The core lists the card once per summoning procedure (its own, Dragon Lord's Decree ...): one Special Summon, and
  // the core's procedure question that follows explains each condition (procedureOptions).
  const specials = choices.filter(
    (a) =>
      a.response.type === R.SELECT_IDLECMD &&
      a.response.action === I.SELECT_SPECIAL_SUMMON,
  );
  for (const [i, a] of choices.entries()) {
    if (
      (acts.length > 1 && acts.includes(a) && a !== acts[0]) ||
      (specials.length > 1 && specials.includes(a) && a !== specials[0])
    )
      continue;
    const b = document.createElement("button");
    b.dataset.act = a.response.type + ":" + a.response.action;
    if (specials.length > 1 && a === specials[0]) {
      b.textContent = "Special Summon";
      b.onclick = (e) => {
        e.stopPropagation();
        removeActions();
        stageChoice(a.response, a.label, code, where);
      };
      pop.append(b);
      continue;
    }
    if (acts.length > 1 && a === acts[0]) {
      b.textContent = heads[i];
      b.dataset.effectChooser = "";
      b.onclick = (e) => {
        e.stopPropagation();
        openEffectChooser(acts, code, where);
      };
      pop.append(b);
      continue;
    }
    b.textContent =
      (heads.indexOf(heads[i]) !== heads.lastIndexOf(heads[i]) &&
        effectName(a)) ||
      heads[i];
    b.onclick = (e) => {
      e.stopPropagation();
      removeActions();
      stageChoice(a.response, a.label, code, where);
    };
    pop.append(b);
  }

  const reason =
    busy || state.settings.explainActions === false
      ? ""
      : activationReason(player, loc, seq, code);
  if (reason) pop.prepend(greyedActivate(pop, reason, el));
  const attackWhy =
    busy || state.settings.explainActions === false
      ? ""
      : attackReason(player, loc, seq);
  if (attackWhy) pop.prepend(greyedActivate(pop, attackWhy, el, "Attack"));
  // No Inspect button (user, Dec 15): holding a card, right-clicking it, a double tap, X on a controller and the Inspect
  // hotkey open its window. A card with nothing to do now opens no menu at all.
  if (!pop.children.length) return;
  document.body.append(pop);
  const rect = pageRect(el),
    height = pop.offsetHeight + raiseHandCard(el);
  pop.style.left =
    Math.max(
      3,
      Math.min(
        pageWidth() - pop.offsetWidth - 3,
        rect.left + rect.width / 2 - pop.offsetWidth / 2,
      ),
    ) + "px";
  pop.style.top = Math.max(4, rect.top - height - 8) + "px";
  lesson?.coach.sync();
}

// The cards a card-selection prompt offers, as {c: card, i: index}; empty unless it is the player's prompt.
function selectionEntries(pending = engine?.pending) {
  if (!pending || pending.player !== 0) return [];
  if ([M.SELECT_CARD, M.SELECT_TRIBUTE, M.SELECT_SUM].includes(pending.type))
    return pending.selects.map((c, i) => ({ c, i }));
  if (pending.type === M.SELECT_UNSELECT_CARD)
    return [...pending.select_cards, ...pending.unselect_cards].map((c, i) => ({
      c,
      i,
    }));
  return [];
}

// A card already picked is marked on the field and in the hand. In a pick-and-unpick prompt (Tributes for Ra and other
// Gods, Tribute Payment's extra Tribute) the core keeps the picked cards in unselect_cards, after select_cards; flag
// 28265d18 (Dec 14): nothing marked them, so a player tapping toward Ra's 4 Tributes kept taking back their own picks.
function targetPicked(m, i) {
  return m?.type === M.SELECT_UNSELECT_CARD
    ? i >= (m.select_cards?.length || 0)
    : pickSet.has(i);
}

// True for cards on the monster or spell/trap zones (EDOPro LOCATION_MZONE / SZONE).
function fieldEntry(entry) {
  return [L.MZONE, L.SZONE].includes(entry.location);
}

// Your own hand is picked in place too (user, 2026-11-15): a Ritual tribute window hid the field monsters you could pick.
function handEntry(entry) {
  return entry.location === L.HAND && entry.controller === 0;
}
// True for cards on the field or in the hand.
function boardEntry(entry) {
  return fieldEntry(entry) || handEntry(entry);
}

// Small badge naming where a selectable card sits (e.g. "Your field", "Opponent's GY").
function placeBadge(entry) {
  const place =
    cardPlace(entry, L) ||
    (entry?.location === 0 &&
    (entry.controller ?? entry.player) === 0 &&
    engine?.riteVault?.[0]?.includes(Number(entry.code))
      ? { own: true, text: "Extra" }
      : null);
  return place
    ? `<small class="card-place ${place.own ? "" : "enemy"}">${place.text}</small>`
    : "";
}

// A monster dragged from the hand onto one of your monsters Tributes it (hand-drag.js dropTribute, user 2026-12-20): picked
// in the Tribute window when more are needed, answered at once (dragTribute, from scheduleAI) when it is enough alone.
function defaultTributeSelection(pending) {
  if (
    pending?.player !== 0 ||
    pending.type !== M.SELECT_TRIBUTE ||
    tributeDefaultPrompt === pending
  )
    return;
  tributeDefaultPrompt = pending;
  pickSet.clear();
  const t = screen === "duel" ? handDrag.tributeFor(pending) : null;
  if (t) pickSet.add(t.index);
}
function dragTribute(m) {
  const t = handDrag.tributeFor(m);
  return t?.complete ? { type: R.SELECT_TRIBUTE, indicies: [t.index] } : null;
}

// Double tap on a card just picked in a "choose up to N" selection confirms it when valid (PlaNow, Dec 20; see stageChoice).
let lastPick = null;
// Answers a selection prompt by toggling or confirming the card with index n.
function chooseTarget(index) {
  const pending = engine.pending,
    entry = selectionEntries(pending).find((x) => x.i === index)?.c;
  if (!entry) return;

  if (attackTargetSelection(pending))
    return respond({ type: R.SELECT_CARD, indicies: [index] });

  if (targetKnown(entry))
    setPreview(entry.code, {
      dataset: {
        zone: [entry.controller, entry.location, entry.sequence].join(","),
      },
    });

  if (pending.type === M.SELECT_UNSELECT_CARD)
    return stageChoice(
      { type: R.SELECT_UNSELECT_CARD, index: index },
      `${index < pending.select_cards.length ? "Select" : "Remove"} ${targetKnown(entry) ? engine.name(entry.code) : "hidden card"}`,
      targetKnown(entry) ? entry.code : 0,
      entry,
    );

  if (pickSet.has(index)) {
    if (
      lastPick &&
      lastPick.n === index &&
      lastPick.key === promptKey() &&
      performance.now() - lastPick.time < DOUBLE_TAP_MS &&
      materialStatus(pending, pickSet, engine, M).valid
    ) {
      lastPick = null;
      return confirmTargets();
    }
    lastPick = null;
    pickSet.delete(index);
  } else {
    lastPick = { n: index, key: promptKey(), time: performance.now() };
    if (pending.max === 1) pickSet.clear();
    if (pending.max > 0 && pickSet.size + 1 > pending.max)
      return toast("Maximum selected — deselect a card first.");
    pickSet.add(index);
  }

  if (
    pickSet.size === pending.max &&
    materialStatus(pending, pickSet, engine, M).valid
  )
    return confirmTargets();

  renderDuel();
}

// Ghost Destruction's banish can be left to chance (Discord; developer, 2026-12-01: "add a 'random' button to it").
const RANDOM_PICK_RELICS = new Set(["ghost_destruction"]);
// True when a card prompt may be answered with a random card (the Random button).
function randomPickAllowed(pending) {
  return (
    pending?.player === 0 &&
    pending.type === M.SELECT_CARD &&
    RANDOM_PICK_RELICS.has(pending.relic) &&
    pending.max >= 1 &&
    pending.selects?.length > 0
  );
}
// Answers the card prompt with one random card from its list.
function randomTarget() {
  const pending = engine.pending;
  if (!randomPickAllowed(pending)) return;
  return respond({
    type: R.SELECT_CARD,
    indicies: [Math.floor(Math.random() * pending.selects.length)],
  });
}
// Status line and confirm/cancel buttons under a card-selection prompt.
// counted: the window's heading already says how many are picked (pick-heading.js).
function selectionControls(pending, counted = false) {
  const status = materialStatus(pending, pickSet, engine, M);
  return (
    (counted
      ? ""
      : `<div class="selection-status" role="status">${esc(status.text)}</div>`) +
    (pending.type === M.SELECT_UNSELECT_CARD
      ? `${pending.can_finish || pending.can_cancel ? (pending.can_finish ? duelConfirm("Confirm materials", "unselect-done") : duelCancel("Cancel", "unselect-done")) : ""}`
      : `${randomPickAllowed(pending) ? btn("Random", "random-target", 'aria-label="Choose one at random" title="Choose one at random"', "random-pick") : ""}${duelConfirm("Confirm selection", "confirm-target", status.valid ? "" : "disabled")}${pending.can_cancel ? duelCancel("Cancel", "cancel-target") : ""}`)
  );
}

// Markup showing a monster's current level next to its printed level when they differ.
function levelChangeMarkup(live) {
  const base = Number(card(live?.code)?.level),
    current = live?.level;

  if (
    !Number.isInteger(current) ||
    !Number.isFinite(base) ||
    base < 1 ||
    current < 1 ||
    current === base
  )
    return "";

  return `<span class="level-change" title="Level changed from ${base} to ${current}" aria-label="Level changed from ${base} to ${current}"><img src="assets/icons/level-star.png" alt="">${current}</span>`;
}

// Shiny cards (user, 2026-12-19; shiny-cards.js): the player's own list from the profile; an online opponent's from
// the room (Draft/Ultimate Collector) or the Tag hello, picked the same way as their sleeve in backFor.
setShinySources(
  () => state.profile,
  () => {
    const tag = snapshot?.tag;
    return tag?.pvp && tagUI
      ? tagUI.isCollector
        ? tagUI.opponentShiny?.()
        : tagUI.session?.partnerShiny
      : null;
  },
  () => {
    const tag = snapshot?.tag;
    return tag && !tag.pvp ? tagUI?.session?.partnerShiny : null;
  },
);
// Whose shiny list a duel card uses, the same way backFor/fieldBack pick a sleeve: by the card's owner; on your side of a
// Tag co-op duel, the teammate who put it on the field, else (hand, piles) the one whose turn it is.
function shinySide(c, player, loc, seq) {
  const owner = c?.owner === 0 || c?.owner === 1 ? c.owner : player;
  if (owner === 1) return 1;
  const tag = snapshot?.tag;
  if (!tag || tag.pvp || !tagUI) return 0;
  const seat =
    (owner === player && loc != null
      ? tag.fieldSeats?.[loc + ":" + seq]
      : undefined) ??
    tag.activeSeats?.[0] ??
    tag.localSeat;
  return seat === tag.localSeat ? 0 : 2;
}
// A field card's foil. A token shines when the card that made it is shiny for that card's side (duel.js
// trackTokenSource; pending input 2026-12-27, item 56).
function fieldShinyFoil(live, player, loc, seq) {
  const source =
    loc === L.MZONE && engine?.tokenSources?.get(player + ":" + seq);
  return source?.code
    ? shinyFoil(
        source.code,
        shinySide({ owner: source.player }, player, loc, seq),
      )
    : shinyFoil(live.code, shinySide(live, player, loc, seq));
}
// After the duel (user, Dec 22): the window that shows the card that turned shiny in it (shiny-cards.js).
function shinyPopup(code) {
  if (code && card(code))
    showShinyPopup({
      code,
      name: card(code).name,
      src: image(code),
      sound: () => playUISound("inspect-open"),
    });
}
// Card sleeves (sleeves.js, 2026-11-12): your face-down cards and piles show your sleeve. In a Tag duel a teammate's
// cards show theirs: the partner who put the card on the field, else (piles, flights) the partner whose turn it is.
// The opponent's cards, CPU or human, always show the normal back.
function backFor(player, location, sequence) {
  // Online opponents show theirs (user, 2026-11-12): Draft Duels and Ultimate Collector from the room, a Tag PvP rival
  // from their hello. The CPU always keeps the normal back.
  if (player !== 0) {
    const tag = snapshot?.tag,
      other =
        tag?.pvp && tagUI
          ? tagUI.isCollector
            ? tagUI.opponentSleeve?.()
            : tagUI.session?.partnerSleeve
          : null;
    return other == null ? CARD_BACK : sleeveImage(content, other);
  }
  const own = chosenSleeveImage(content, state.settings, state.profile),
    tag = snapshot?.tag;
  if (!tag || tag.pvp || !tagUI) return own;
  const seat =
    (location != null
      ? tag.fieldSeats?.[location + ":" + sequence]
      : undefined) ??
    tag.activeSeats?.[0] ??
    tag.localSeat;
  if (seat === tag.localSeat) return own;
  const partner = tagUI.session?.partnerSleeve;
  return partner == null ? CARD_BACK : sleeveImage(content, partner);
}
// A face-down card keeps its owner's sleeve when the other player takes control of it, as it would in real life
// (user, 2026-11-12). The Tag seat lookup only applies on the owner's own side.
function fieldBack(live, player, loc, seq) {
  const owner = live?.owner === 0 || live?.owner === 1 ? live.owner : player;
  return owner === player ? backFor(player, loc, seq) : backFor(owner);
}
// Drag to attack from Main Phase 1 (user, 2026-12-15): a face-up Attack Position monster can be dragged while the
// Battle Phase can still be entered; attack-drag.js then enters it and declares the attack step by step. One core
// choices() call per prompt, not per zone.
let battleNextPrompt = null,
  battleNextOk = false;
function canDragIntoBattle(m = engine?.pending) {
  if (
    !engine ||
    !m ||
    m.player !== 0 ||
    m.type !== M.SELECT_IDLECMD ||
    tagUI?.watching
  )
    return false;
  if (m !== battleNextPrompt) {
    battleNextPrompt = m;
    battleNextOk = engine
      .choices()
      .some(
        (a) =>
          !a.code &&
          a.response.type === R.SELECT_IDLECMD &&
          a.response.action === I.TO_BP,
      );
  }
  return battleNextOk;
}
// One field zone cell of the duel board at (col,row): its card, place-selection highlight and drop target.
function zone(live, player, loc, seq, col, row, label = "") {
  const pending = engine.pending,
    isPlace =
      pending?.player === 0 &&
      [M.SELECT_PLACE, M.SELECT_DISFIELD].includes(pending.type) &&
      !autoPlaces(pending);
  const option = isPlace
    ? engine
        .choices(pending)
        .find(
          (a) =>
            a.response.places?.[0]?.player === player &&
            a.response.places[0].location === loc &&
            a.response.places[0].sequence === seq,
        )
    : null;

  const target = selectionEntries(pending).find(
    (x) =>
      x.c.controller === player && x.c.location === loc && x.c.sequence === seq,
  );

  // Blindfold, the boss curse (masked-monsters.js, user 2026-12-21): an opponent's monster you are not shown is drawn as a
  // card back with a "?" mark (it is face-up: an attack does not flip it), with no name, stats or preview.
  const masked = player === 1 && loc === L.MZONE && !!live?.masked,
    known =
      !masked &&
      live &&
      !!live.code &&
      (player === 0 ||
        !!(live.position & POS_FACEUP) ||
        !!engine.knownFieldCard?.(0, {
          ...live,
          controller: player,
          location: loc,
          sequence: seq,
        })),
    hidden = live && (masked || !(live.position & POS_FACEUP)),
    mon = loc === L.MZONE;
  const attack =
    live &&
    legalCardActions(player, loc, seq, live.code).some(
      (a) =>
        a.response.type === R.SELECT_BATTLECMD &&
        a.response.action === B.SELECT_BATTLE,
    );

  const locked =
    !live &&
    !option &&
    ((snapshot?.players?.[player]?.locked || 0) >>
      (loc === L.MZONE ? seq : 8 + seq)) &
      1;
  // Dec 23b: a face-up negated card (is_disabled, the core's STATUS_DISABLED, as the dual screen reads it) gets "negated":
  // greyed out by CSS only (_02-duel-field.scss), no per-frame work.
  return `<button class="zone ${player ? "enemy" : ""} ${!live ? "empty" : ""}${locked ? " locked-zone" : ""}${known && !hidden && live.is_disabled ? " negated" : ""} ${loc === L.SZONE && seq === 5 ? "field-spell-zone" : ""} ${mon && live && live.position & 12 ? "defense" : ""} ${option || target ? "selectable" : ""}${attack ? " can-attack" : ""}${!attack && mon && player === 0 && live && live.position & 1 && canDragIntoBattle(pending) ? " can-attack-next" : ""} ${target && targetPicked(pending, target.i) ? "target-picked" : ""}" style="grid-column:${col};grid-row:${row}" data-zone="${player},${loc},${seq}"${locked ? ' title="Locked zone"' : ""} ${target ? `data-field-target="${target.i}"` : ""} ${known ? `data-code="${live.code}" data-preview="${live.code}"` : ""}${known && !hidden ? ` data-frame="${cardFrame(live.code)}"` : ""}>${live ? `<img src="${hidden && !live.watchRevealed ? fieldBack(live, player, loc, seq) : image(live.code)}" alt="${known ? esc(card(live.code)?.name) : "Face-down card"}">${known && !hidden ? fieldShinyFoil(live, player, loc, seq) : ""}${hidden && live.watchRevealed ? '<span class="cpu-set-badge">SET</span>' : ""}${masked ? '<span class="masked-badge" title="Blindfold" aria-hidden="true">?</span>' : ""}` : loc === L.SZONE && seq === 5 ? '<span class="field-spell-icon" aria-hidden="true"></span>' : esc(label || "")}${known && mon && !hidden ? `<span class="power"><b data-stat="attack" data-value="${live.attack}" class="${live.attack > (card(live.code)?.atk ?? live.attack) ? "stat-up" : live.attack < (card(live.code)?.atk ?? live.attack) ? "stat-down" : ""}">${statText(live.attack)}</b> / <b data-stat="defense" data-value="${live.defense}">${statText(live.defense)}</b></span>` : ""}${known && !hidden ? cardCountersMarkup(live) : ""}${known && mon ? levelChangeMarkup(live) : ""}${attack ? '<span class="sword" role="img" aria-label="Can attack" title="Can attack"></span>' : ""}</button>`;
}

// Contact Fusions such as XY-Dragon Cannon are Special Summoned straight from the Extra Deck, with no Spell to prompt them.
// The Extra Deck, or the Deck when a card Special Summons itself from there (Metalzoa, Red-Eyes Black Metal Dragon).
function pileSummons(player, kind) {
  const pending = engine.pending,
    loc = { extra: L.EXTRA, deck: L.DECK }[kind];
  return player === 0 &&
    loc !== undefined &&
    pending?.player === 0 &&
    pending.type === M.SELECT_IDLECMD
    ? (pending.special_summons || []).filter((entry) => entry.location === loc)
    : [];
}
// The Graveyard glows too when a card in it can act now, such as Last Will's later Special Summon (flag 9cd89f0b).
function graveActionReady(player) {
  const pending = engine.pending;
  return (
    player === 0 &&
    pending?.player === 0 &&
    pending.type === M.SELECT_IDLECMD &&
    [...(pending.activates || []), ...(pending.special_summons || [])].some(
      (entry) => entry.location === L.GRAVE,
    )
  );
}
// True if the pile has a card that can be summoned from it right now (shows the pile glow).
function extraSummonReady(player, kind) {
  return (
    pileSummons(player, kind).length > 0 ||
    (kind === "grave" && graveActionReady(player)) ||
    (kind === "extra" &&
      player === 0 &&
      riteSummonEntries(engine.pending).length > 0)
  );
}
// One pile (deck, Extra Deck, graveyard, banished) at (col,row) with its count and action hooks.
function pile(player, kind, col, row) {
  const side = snapshot.players[player],
    items = side[kind],
    count = Array.isArray(items) ? items.length : items;
  const name = {
    deck: "Deck",
    extra: "Extra",
    grave: "Graveyard",
    banished: "Banished",
  }[kind];
  const top = Array.isArray(items) ? items.filter(Boolean).at(-1) : null;
  const shown =
    kind === "deck"
      ? side.deckTop
      : top && (kind === "grave" || top.position & POS_FACEUP)
        ? top.code
        : null;
  const visible = !!shown;
  const img = count ? (visible ? image(shown) : backFor(player)) : null;
  // Dec 23b (dev, Discord Dec 22): the Pixel Art look frames the face-up top card of the Graveyard and banished pile
  // like the field's cards (data-frame, _31-duel-looks.scss); it showed the whole card shrunk, blurry.
  const frame =
    visible && kind !== "deck" ? ` data-frame="${cardFrame(shown)}"` : "";
  return `<button class="zone pile${kind === "deck" && count > 10 ? " stacked" : ""}${extraSummonReady(player, kind) ? " summon-ready" : ""}" style="grid-column:${col};grid-row:${row}" data-pile="${player},${kind}" ${visible ? `data-preview="${shown}"` : ""}${frame}>${img ? `<img src="${img}">` : ""}<span class="count">${count || 0}</span><span class="zone-name">${name}</span></button>`;
}

const phases = [
  [1, "DP"],
  [2, "SP"],
  [4, "MP1"],
  [8, "BP"],
  [256, "MP2"],
  [512, "EP"],
];

// Display name of an EDOPro phase bit (PHASE_DRAW 1, STANDBY 2, MAIN1 4, BATTLE 8-128, MAIN2 256, END 512).
function phaseName(phase) {
  return phase >= PHASE_BATTLE_START && phase < PHASE_MAIN2
    ? "BATTLE PHASE"
    : {
        1: "DRAW PHASE",
        2: "STANDBY PHASE",
        4: "MAIN PHASE 1",
        256: "MAIN PHASE 2",
        512: "END PHASE",
      }[phase] || "DUEL";
}

let battleBlockedUntil = 0,
  battleUnlockTimer,
  chainBuzzed = null;
// Drag a monster with the sword onto a target to attack (attack-drag.js, user 2026-11-21). The drop replays the same
// taps: Attack, then the "Attack directly?" answer, then the target, so the tap flow is unchanged.
// Drags work in the tutorial duel too (user, Dec 23): they answer the same prompts as taps, so the script still checks
// each move (respond() → lesson.script.check) and nudges a wrong one.
const attackDrag = installAttackDrag({
  M,
  L,
  root: () => app,
  active: (loose) =>
    screen === "duel" &&
    !!engine &&
    !!snapshot &&
    (loose ||
      (!busy &&
        !modal.open &&
        !cpuViewer &&
        !inspectionPaused() &&
        engine.pending?.player === 0 &&
        engine.pending.type === M.SELECT_BATTLECMD)),
  pending: () => engine?.pending,
  hint: () => engine?.selectionHint,
  attacker: () => engine?.attacker,
  busy: () => busy,
  attackFor: (seq) => {
    const monster = snapshot?.players?.[0]?.monsters?.[seq];
    if (!monster) return null;
    const choice = legalCardActions(0, L.MZONE, seq, monster.code).find(
      (a) =>
        a.response.type === R.SELECT_BATTLECMD &&
        a.response.action === B.SELECT_BATTLE,
    );
    return choice
      ? {
          choice,
          canDirect:
            !!engine.pending.attacks?.[choice.response.index]?.can_direct,
        }
      : null;
  },
  idleActive: () =>
    screen === "duel" &&
    !!engine &&
    !!snapshot &&
    !busy &&
    !modal.open &&
    !cpuViewer &&
    !inspectionPaused() &&
    canDragIntoBattle(engine.pending),
  battleFor: (seq) => {
    const c = snapshot?.players?.[0]?.monsters?.[seq];
    if (!c || !(c.position & 1) || !canDragIntoBattle(engine.pending))
      return null;
    return {
      canDirect:
        !snapshot.players[1]?.monsters?.some(Boolean) ||
        engine.attacksDirectly(seq),
    };
  },
  enterBattle: () => {
    removeActions();
    const a = phaseAction(8);
    battlePhaseNotice(a);
    if (a) respond(a.response);
  },
  declare: (choice, seq) => {
    removeActions();
    const monster = snapshot.players[0].monsters[seq];
    stageChoice(choice.response, choice.label, monster?.code || 0, {
      controller: 0,
      location: L.MZONE,
      sequence: seq,
    });
  },
  answerYesNo: (yes) => {
    const i = engine.choices().findIndex((a) => a.response.yes === yes);
    if (i >= 0) action("response", { dataset: { response: String(i) } });
  },
  chooseTarget: (i) => chooseTarget(i),
  rerender: () => renderDuel(),
  onStart: () => removeActions(),
});
// Drag a hand card onto your field to play it (hand-drag.js, user 2026-11-22). It replays the taps: one legal action plays,
// several open the action buttons where it was dropped, and the dropped zone answers the zone prompt that follows.
const handDrag = installHandDrag({
  M,
  L,
  I,
  root: () => app,
  // Any hand card can be dragged to fidget (user, 2026-11-23) whenever a duel is on screen with no window over it.
  idle: () => screen === "duel" && !!snapshot && !modal.open,
  // Hand order (dragging a card along the hand) lasts one duel.
  owner: () => engine,
  cardInfo: (code) => {
    const data = card(code)?.data || engine?.cards?.get?.(code)?.data || {};
    return { type: Number(data.type) || 0, level: Number(data.level) & 0xff };
  },
  active: () =>
    screen === "duel" &&
    !!engine &&
    !!snapshot &&
    !busy &&
    !modal.open &&
    !cpuViewer &&
    !inspectionPaused() &&
    engine.pending?.player === 0 &&
    engine.pending.type === M.SELECT_IDLECMD,
  pending: () => engine?.pending,
  choices: (pending) => engine.choices(pending),
  actionsFor: (seq, code) => legalCardActions(0, L.HAND, seq, code),
  play: (choice, seq, code) => {
    removeActions();
    stageChoice(choice.response, choice.label, code, {
      controller: 0,
      location: L.HAND,
      sequence: seq,
    });
  },
  showActions: (el, seq, code, x, y) => {
    showCardActions(el, 0, L.HAND, seq, code);
    const pop = document.querySelector(".action-pop");
    if (pop) {
      x = unzoom(x);
      y = unzoom(y);
      pop.style.left =
        Math.max(
          3,
          Math.min(pageWidth() - pop.offsetWidth - 3, x - pop.offsetWidth / 2),
        ) + "px";
      pop.style.top =
        Math.max(
          4,
          Math.min(
            pageHeight() - pop.offsetHeight - 4,
            y - pop.offsetHeight - 12,
          ),
        ) + "px";
    }
    return pop;
  },
  onStart: () => removeActions(),
});

// After cancelling, disables the Battle Phase button for 500 ms so a double tap cannot skip the phase.
function guardBattleAfterCancel() {
  battleBlockedUntil = performance.now() + 500;
  clearTimeout(battleUnlockTimer);
  document
    .querySelectorAll('[data-phase="8"]')
    .forEach((b) => (b.disabled = true));
  battleUnlockTimer = setTimeout(() => {
    if (screen === "duel")
      document
        .querySelectorAll('[data-phase="8"]')
        .forEach((b) => (b.disabled = !phaseAction(8)));
  }, 510);
}

document.addEventListener(
  "click",
  (e) => {
    if (screen === "duel" && e.target.closest(".duel-cancel,.reaction-decline"))
      guardBattleAfterCancel();
  },
  true,
);

// The board draws the phase buttons from phaseOpen, never from the 500 ms guard above: a redraw during the guard put
// "BP disabled" into the drawn board, the guard's timer then enabled the live button, and duel-dom.js only applies
// changes between two drawn boards, so BP stayed lit through the opponent's whole turn (Nori, Draft video, Discord
// 2026-12-20; solo too). The guard keeps the live button disabled itself (guardBattleAfterCancel, renderDuel).
function phaseAction(phase) {
  if (phase === PHASE_BATTLE_START && performance.now() < battleBlockedUntil)
    return null;
  return phaseOpen(phase);
}
function phaseOpen(phase) {
  const pending = engine.pending;
  if (pending?.player !== 0) return null;
  return engine
    .choices()
    .find(
      (a) =>
        !a.code &&
        ((phase === PHASE_BATTLE_START &&
          a.response.type === R.SELECT_IDLECMD &&
          a.response.action === I.TO_BP) ||
          (phase === PHASE_MAIN2 &&
            a.response.type === R.SELECT_BATTLECMD &&
            a.response.action === B.TO_M2) ||
          (phase === PHASE_END &&
            ((a.response.type === R.SELECT_IDLECMD &&
              a.response.action === I.TO_EP) ||
              (a.response.type === R.SELECT_BATTLECMD &&
                a.response.action === B.TO_EP)))),
    );
}
// Why the Battle Phase can't be entered (developer, 2026-12-01: only when the player taps Battle Phase, top right like an
// error message). The lock's card comes from the core (prompt-sources.js: EFFECT_CANNOT_BP / EFFECT_SKIP_BP). A skipped
// Battle Phase can still be tapped (the core then moves on to Main Phase 2), so that tap names the card too.
function battlePhaseNotice(action) {
  if (screen !== "duel" || !engine || performance.now() < battleBlockedUntil)
    return;
  const lock = engine.battleLock,
    pending = engine.pending,
    name = lock?.code ? card(lock.code)?.name || engine.name(lock.code) : "";
  if (action) {
    if (lock?.kind === "skip")
      toast(
        name
          ? `${name}: you skip this Battle Phase.`
          : "You skip this Battle Phase.",
        { replace: true },
      );
    return;
  }
  if (snapshot?.finished) return;
  if (engine.player !== 0)
    return toast("You can only enter the Battle Phase during your turn.", {
      replace: true,
    });
  if (pending?.player !== 0 || pending.type !== M.SELECT_IDLECMD) return;
  toast(
    engine.phase === PHASE_MAIN2
      ? "The Battle Phase is over for this turn."
      : engine.turn === 1
        ? "No Battle Phase on the first turn."
        : lock?.kind === "cannot" && name
          ? `${name}: you can't enter the Battle Phase this turn.`
          : "You can't enter the Battle Phase right now.",
    { replace: true },
  );
}
// Why Main Phase 2 / End Phase are locked when the core forces attacks (Berserker's Pact, user 2026-12-08; Berserk Gorilla):
// from Main Phase 1 the turn must go to the Battle Phase, and in it a monster that must attack still can.
function forcedBattleNotice(phase) {
  if (!engine || engine.player !== 0 || snapshot?.finished) return;
  const pending = engine.pending;
  if (pending?.player !== 0) return;
  if (
    pending.type === M.SELECT_IDLECMD &&
    phase === PHASE_END &&
    pending.to_bp &&
    !pending.to_ep
  )
    return toast("You must enter the Battle Phase this turn.", {
      replace: true,
    });
  // flag fc040c92d1af (2026-12-13): with Blue-Eyes White Dragon unable to attack (Burst Stream of Destruction), the player
  // read the lock as the relic forcing Blue-Eyes and called it a soft-lock; it was Warrior Dai Grepher's second attack
  // (Berserker's Pact). The notice names the monsters the core still lists as able to attack.
  if (
    pending.type === M.SELECT_BATTLECMD &&
    pending.attacks?.length &&
    ((phase === PHASE_MAIN2 && !pending.to_m2) ||
      (phase === PHASE_END && !pending.to_ep))
  ) {
    const able = [
      ...new Set(
        pending.attacks
          .map((c) => card(c.code)?.name || engine.name(c.code))
          .filter(Boolean),
      ),
    ];
    toast(
      able.length
        ? `${able.join(", ")} can still attack: monsters you control must attack, if able.`
        : "A monster you control must attack, if able.",
      { replace: true },
    );
  }
}
// A disabled button gets no click, so the locked Battle Phase, Main Phase 2 and End Phase buttons let taps through (mobile.css) to their row.
document.addEventListener("click", (e) => {
  if (screen !== "duel" || e.target.closest("button")) return;
  const row = e.target.closest(".phases");
  if (!row) return;
  for (const button of row.querySelectorAll(
    '[data-phase="8"]:disabled,[data-phase="256"]:disabled,[data-phase="512"]:disabled',
  )) {
    const rect = button.getBoundingClientRect();
    if (
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom
    ) {
      const phase = +button.dataset.phase;
      if (phase === PHASE_BATTLE_START) battlePhaseNotice(null);
      else forcedBattleNotice(phase);
      return;
    }
  }
});

// True while the player is choosing tributes for a Normal Summon or Set.
function normalTributeSelection(pending) {
  return (
    !!pending &&
    pending.player === 0 &&
    pending.type === M.SELECT_TRIBUTE &&
    !!engine.materialSubject &&
    pending.selects.length > 0 &&
    pending.selects.every((entry) => entry.location === L.MZONE)
  );
}

// True while the player is choosing which monster to attack.
function attackTargetSelection(pending) {
  return (
    !!pending &&
    pending.player === 0 &&
    pending.type === M.SELECT_CARD &&
    engine.selectionHint === 549 &&
    engine.attacker?.player === pending.player &&
    pending.selects?.length > 0 &&
    pending.selects.every(
      (entry) =>
        entry.controller !== pending.player && entry.location === L.MZONE,
    )
  );
}

// True when the prompt's cards are on the field, so they are picked by tapping the board.
function fieldSelectBare(pending) {
  return (
    !!pending &&
    pending.player === 0 &&
    selectionEntries(pending).some((x) => fieldEntry(x.c))
  );
}

// Confirm / cancel / finish buttons for picking cards on the field.
function fieldSelectionControls(pending) {
  if (pending?.type === M.SELECT_UNSELECT_CARD)
    return `${pending.can_finish ? duelConfirm("Finish selection", "unselect-done") : ""}${pending.can_cancel ? duelCancel("Cancel", "cancel-target") : ""}`;
  const status = materialStatus(pending, pickSet, engine, M);
  return `${duelConfirm("Confirm selection", "confirm-target", status.valid ? "" : "disabled")}${pending.can_cancel ? duelCancel("Cancel", "cancel-target") : ""}`;
}

let partnerHidden = false;
// A duel's first drawing: both hands start empty, and the queued draws and relics fill them as they play (patchHand).
// The whole opening hand, relics' cards included, used to show before the coin toss that drew them (Discord, 2026-12-29).
// The caller draws the board again after playDuelCues.
function renderOpening() {
  const opened = snapshot;
  snapshot = {
    ...opened,
    players: opened.players.map((player) => ({ ...player, hand: [] })),
  };
  try {
    render();
  } finally {
    snapshot = opened;
  }
}
// The snapshot the board was last drawn from. When it is already the one the cues lead to (a duel's opening, a Tag/Draft
// update drawn before its cues, a redraw during them), the hand rows already show the result and patchHand leaves them
// alone (Discord Dec 11: blank cards at the end of the hand at the start of a duel, the opponent's hand count off).
let handsDrawnFrom = null;
// Draws (or updates in place) the whole duel board from `snapshot`: both fields, hands, piles, LP, phases, prompt. Hot path: called after every engine message.
function renderDuel() {
  if (!snapshot) return;
  wakeActGlowBlink();
  if (!partnerHidden) handsDrawnFrom = snapshot;
  if (
    screen === "duel" &&
    engine &&
    ((summonMusic.has(engine) && !activeSummonMusic()) || modMonsterMusicOn())
  )
    track(screenMusic());
  if (sandbox?.tag) syncFreeTag();
  if (sandbox?.tag || cpuPlaysDuel()) {
    if (partnerHolds() && !partnerHidden) {
      const owner = engine,
        pending = engine.pending,
        shown = snapshot,
        hidden = { ...shown, pending: null };
      owner.pending = null;
      snapshot = hidden;
      partnerHidden = true;
      try {
        return renderDuel();
      } finally {
        partnerHidden = false;
        if (owner.pending === null) owner.pending = pending;
        if (snapshot === hidden) snapshot = shown;
      }
    }
  }
  attackDrag.afterRender();
  handDrag.afterRender();
  const enemyBack = backFor(1),
    inspectionScroll =
      document.querySelector(".duel>.inspection")?.scrollTop || 0;
  const previousCounters = new Map(
    [...document.querySelectorAll(".zone .card-counter")].map((el) => [
      el.closest(".zone").dataset.zone + ":" + el.dataset.counterKind,
      Number(el.dataset.count),
    ]),
  );
  const board = snapshot,
    run = state.run,
    pending = engine.pending;
  defaultTributeSelection(pending);
  const displayTurn = Math.max(
    0,
    board.turn - (run.first_player === 1 ? 1 : 0),
  );
  const handCount = board.players[0].hand.filter(Boolean).length;
  const handCardWidth = Math.min(
    100 / 7,
    100 / (handCount - 0.3 * (handCount - 1)),
  );
  const handOverlap = Math.max(
    0,
    (handCount * handCardWidth - 100) / Math.max(1, handCount - 1),
  );
  const handStyle =
    handCount > 7
      ? ' style="--hand-card-width:' +
        handCardWidth.toFixed(4) +
        "%;--hand-overlap:" +
        handOverlap.toFixed(4) +
        '%"'
      : "";
  const [own, opponent] = board.tag
    ? activeTagCharacters(content, tagUI.view, board.tag)
    : [character(), angryGrandpa(run) || content.characters[run.opponent]];
  const rows = [];
  // The backdrop belongs to the first opponent shown, and stays for the whole duel even as Tag seats alternate.
  if (
    duelSceneOwner !== engine ||
    duelSceneNumber !== engine.presentationDuel
  ) {
    duelSceneOwner = engine;
    duelSceneNumber = engine.presentationDuel;
    duelScene = duelBackgroundOf(opponent);
    if (duelScene?.picture)
      duelScene =
        "picture:" + (modAssetURL(duelScene.picture) || duelScene.picture);
    document.dispatchEvent(new Event("duel-background-change"));
  }

  rows.push(collectorResponseOverlay(board, !!tagUI?.isCollector));

  // Opponent sits across the table: their main deck is on our left, zones reverse.

  rows.push(
    pile(1, "deck", 2, 1),
    pile(1, "extra", 8, 1),
    pile(1, "grave", 2, 2),
    pile(1, "banished", 1, 2),
    zone(board.players[1].spells[5], 1, L.SZONE, 5, 8, 2, "Field"),
  );

  for (let i = 0; i < 5; i++) {
    rows.push(
      zone(board.players[1].spells[i], 1, L.SZONE, i, 7 - i, 1),
      zone(board.players[1].monsters[i], 1, L.MZONE, i, 7 - i, 2),
    );
    rows.push(
      zone(board.players[0].monsters[i], 0, L.MZONE, i, i + 3, 4),
      zone(board.players[0].spells[i], 0, L.SZONE, i, i + 3, 5),
    );
  }

  rows.push(
    zone(board.players[0].spells[5], 0, L.SZONE, 5, 2, 4, "Field"),
    pile(0, "extra", 2, 5),
    pile(0, "grave", 8, 4),
    pile(0, "banished", 9, 4),
    pile(0, "deck", 8, 5),
  );

  rows.push(
    `<button id="chain-toggle" data-do="toggle-chain" class="chain-control ${!heldAlwaysChain && (rightClickNoChain || chainMode === "never") ? "chain-disabled" : !heldAlwaysChain && !rightClickNoChain && chainMode === "sometimes" ? "chain-sometimes" : ""}" aria-label="Chain prompts" aria-pressed="${heldAlwaysChain ? "true" : rightClickNoChain ? "false" : chainMode === "sometimes" ? "mixed" : chainMode === "always"}" title="${chainLabel()}" style="grid-column:9;grid-row:5"><img src="textures/chain.png" alt=""><span>${chainLabel()}</span></button>`,
  );

  rows.push(
    `<div class="phases${attacksSpent(pending, M) ? " attacks-spent" : ""}">${phases.map(([phase, label]) => `<button data-phase="${phase}" class="${(phase === PHASE_BATTLE_START ? board.phase >= PHASE_BATTLE_START && board.phase < PHASE_MAIN2 : board.phase === phase) ? "active" : ""}" ${phaseOpen(phase) ? "" : "disabled"}>${label}</button>`).join("")}${selectionEntries(pending).length && !attackTargetSelection(pending) && selectionEntries(pending).every((x) => boardEntry(x.c)) ? fieldSelectionControls(pending) : ""}${attackTargetSelection(pending) && pending.can_cancel && !attackDrag.owesTarget ? duelCancel("Cancel attack", "cancel-target") : ""}</div>`,
  );

  // patchHand's stand-in hand cards are not the template's, so the reconciler (duel-dom.js) would keep them for good.
  app.querySelectorAll(".hand-temp").forEach((node) => node.remove());
  renderDuelDOM(
    app,
    `<div class="duel"><aside class="inspection">${/* Bounty List: the current Bounty above the card details (real birb on Discord, Dec 16; user, Dec 19) */ bountyBanner(run).replace('class="bounty-banner"', 'class="bounty-banner duel-bounty"')}${previewMarkup()}</aside><div class="portrait-relics">${duelRelicRail()}</div><section class="duel-main"><div class="duel-particles" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 37 + 7) % 100}%;--y:${(i * 19 + 3) % 100}%;--delay:-${(i * 1.7).toFixed(2)}s;--duration:${10 + (i % 6)}s;--mote-steps:${2 * (10 + (i % 6))}"></i>`).join("")}</div><div class="lpbar"><div class="life"><strong>${lpText(board.lp[0])}</strong><span>${esc(own.playerName || own.name)}</span></div><div class="turn">TURN<b>${displayTurn}</b>${tagUI?.room?.turnLimit ? `<small class="turn-limit" title="Turn limit">/${tagUI.room.turnLimit}</small>` : ""}</div>${finalCountdownChips()}<div class="life enemy"><span>${run.encore_active && !angryGrandpa(run) ? "World Champion" : esc(opponent.playerName || opponent.name)}</span><strong>${lpText(board.lp[1])}</strong></div></div><div class="field-wrap"><div class="enemy-hand"${enemyHandAttrs(board.players[1].hand)}>${board.players[1].hand
      .map((entry, i) => {
        if (!entry) return "";
        return engine.handRevealed?.(0, entry)
          ? `<button data-inspect="${entry.code}" data-preview="${entry.code}" data-location="1,${L.HAND},${i}" aria-label="Inspect revealed card"><img src="${image(entry.code)}" alt="${esc(engine.name(entry.code))}"></button>`
          : `<img src="${enemyBack}" alt="Hidden card">`;
      })
      .join(
        "",
      )}</div><img class="field-character" src="assets/${opponent.sprite}">${run.fallen_routes?.[run.opponent] ? '<span class="uc-opponent-tag uc-field-tag" title="Ultimate Collector opponent">UC</span>' : ""}<img class="field-character own" data-do="duel-emotes" role="button" tabindex="0" aria-label="Send an emote" src="assets/${own.sprite}"><div class="mat">${rows.join("")}</div></div>${promptMarkup(pending)}<div class="hand"${handStyle}>${board.players[0].hand
      .map((entry, i) => {
        if (!entry) return "";
        if (!entry.code)
          return `<button type="button" class="hand-hidden" tabindex="-1" aria-label="Hidden card"><img src="${backFor(0)}" alt=""></button>`;
        const target = selectionEntries(pending).find(
          (x) => handEntry(x.c) && x.c.sequence === i,
        );
        return `<button data-hand="${i}" ${target ? `data-field-target="${target.i}" class="selectable${targetPicked(pending, target.i) ? " target-picked" : ""}"` : ""} data-code="${entry.code}" data-preview="${entry.code}" data-frame="${cardFrame(entry.code)}"><img src="${image(entry.code)}" alt="${esc(card(entry.code)?.name)}">${shinyFoil(entry.code, shinySide(entry, 0))}${levelChangeMarkup(entry)}${engine.misprintedHands?.[0]?.has(i) ? `<span class="hand-misprint" aria-label="Misprinted card">Misprint · ${statText(entry.attack)} / ${statText(entry.defense)}</span>` : ""}</button>`;
      })
      .join(
        "",
      )}</div><div class="duel-tools duel-tools-left">${relicIndicatorMarkup()}</div><div class="duel-tools duel-tools-right">${tagUI ? `<span class="duel-room-code" aria-label="Room code">${esc(tagUI.session?.code || "")}</span>` : ""}${cheatVisible() ? cheatButton() : ""}${autobattleShown() ? autobattleButton(!autobattlePaused) : ""}${tagUI ? (syncOnlineChat(tagUI), chatDuelButton()) : ""}${squareBtn("Log", "log", logBoxIcon, "duel-log-button")}${squareBtn("Options", "duel-options", navigationIcons.settings, "duel-options-button")}</div></section></div>`,
  );

  // A redraw during the Battle Phase guard keeps BP disabled until the guard's timer ends (the drawn board says phaseOpen).
  if (performance.now() < battleBlockedUntil)
    app
      .querySelectorAll('.phases [data-phase="8"]')
      .forEach((b) => (b.disabled = true));
  if (
    pending?.type === M.SELECT_CHAIN &&
    pending.player === 0 &&
    pending !== chainBuzzed &&
    offerChain(pending)
  ) {
    chainBuzzed = pending;
    juice.buzz(25);
  }

  polishDuel(app, engine, board, card);
  juice.syncDuel(app, {
    turnPlayer: board.player,
    deck: Array.isArray(board.players[0].deck)
      ? board.players[0].deck.length
      : board.players[0].deck,
    handLimit: handSizeLimit(board),
  });

  tagUI?.drawTurnTimer?.();
  positionDuelEmotes();

  syncModalChain();

  decorateReactions();

  decorateEquipTarget();

  decorateEffectTargets(app, board.effectTargets);

  const inspection = document.querySelector(".duel>.inspection");
  if (inspection) {
    inspection.scrollTop = inspectionScroll;
    showHdPictures(inspection);
  }

  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    for (const el of document.querySelectorAll(".zone .card-counter")) {
      const old =
        previousCounters.get(
          el.closest(".zone").dataset.zone + ":" + el.dataset.counterKind,
        ) || 0;
      if (Number(el.dataset.count) > old)
        el.animate(
          compatibilityEnabled()
            ? [{ transform: "scale(1.5)" }, { transform: "scale(1)" }]
            : [
                { transform: "scale(1.5)", filter: "brightness(2)" },
                { transform: "scale(1)", filter: "none" },
              ],
          { duration: 500 },
        );
    }

  const field = [
    ...board.players[0].spells.slice(5, 6),
    ...board.players[1].spells.slice(5, 6),
  ].find((spell) => spell && spell.position & POS_FACEUP);
  if (field) {
    const duel = document.querySelector(".duel");
    if (!duel.classList.contains("has-field")) duel.classList.add("has-field");
    const art = `linear-gradient(#04171988,#031017aa),url('assets/fields/${field.code}.jpg')`;
    if (duel.dataset.fieldArt !== String(field.code)) {
      duel.style.setProperty("--active-field-art", art);
      duel.dataset.fieldArt = String(field.code);
    }
  } else {
    const duel = document.querySelector(".duel");
    if (duel.classList.contains("has-field"))
      duel.classList.remove("has-field");
    if (duel.style.getPropertyValue("--active-field-art"))
      duel.style.removeProperty("--active-field-art");
    if (duel.dataset.fieldArt) delete duel.dataset.fieldArt;
  }

  lesson?.coach.sync();
  drawPendingAttack();
  setLiveRitualSummons(engine?.tagFacade ? 0 : engine?.ritualScarSummons);
}
// A translucent arrow stays from the attacker to its target until the attack ends or is stopped (Answers, Discord
// 2026-11-26: the attack streak only flashed, so during Dark Spirit of the Silent it was unclear which monster attacked).
// It lives inside the duel screen, so leaving the duel removes it.
function drawPendingAttack() {
  const host = document.querySelector(".duel");
  host?.querySelector(".attack-pending")?.remove();
  const a = engine?.attackCard;
  if (!host || !a) return;
  // Only while the attacker is still on the field; a direct attack points at the defender's hand (user, Discord 2026-11-27).
  const here =
    engine.snapshot?.().players?.[a.controller]?.monsters?.[a.sequence];
  if (!here || (a.code && here.code !== a.code)) {
    engine.attackCard = null;
    engine.attackTarget = null;
    return;
  }
  const target = engine.attackTarget,
    src = cueZone({
      controller: a.controller,
      location: L.MZONE,
      sequence: a.sequence,
    }),
    dst =
      (target &&
        cueZone({
          controller: target.controller,
          location: L.MZONE,
          sequence: target.sequence,
        })) ||
      document.querySelector(a.controller === 0 ? ".enemy-hand" : ".hand") ||
      document.querySelector(
        a.controller === 0
          ? ".field-character:not(.own)"
          : ".field-character.own",
      );
  if (!src || !dst) return;
  const from = pageRect(src),
    to = pageRect(dst),
    x = from.x + from.width / 2,
    y = from.y + from.height / 2,
    dx = to.x + to.width / 2 - x,
    dy = to.y + to.height / 2 - y,
    el = document.createElement("div");
  el.className = "attack-pending";
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, {
    left: x + "px",
    top: y + "px",
    width:
      Math.max(0, Math.hypot(dx, dy) - Math.min(to.width, to.height) * 0.3) +
      "px",
    transform: `rotate(${Math.atan2(dy, dx)}rad)`,
  });
  host.append(el);
}

// Your hand size limit, as the Duel sets it (relic_hand_limit and hand_limiter in approved_relic_effects.py): Starving
// Library 3, each Deep Pockets +3, Divine Archive +2, Mass Grave and Empty-Hand Pact -2, Crowded Crypt -4, then each
// Hand Limiter curse -2 (-3 from LVL 2); none on turn 1 when the opponent goes first. Tag duels keep the rule's 6.
// Relic Seal turns the relics off for the Duel, so their limits too (flag 466202c7, 2026-11-08). A face-up Infinite Cards
// on either field removes every limit, the relics' and curses' too (player_rule in approved_relic_effects.py).
function handSizeLimit(board) {
  if (
    board.players.some((player) =>
      // 94163677: Infinite Cards; position & 5: face-up (literals: tests run this function on its own).
      player.spells?.some(
        (spell) => spell?.code === 94163677 && spell.position & 5,
      ),
    )
  )
    return 100;
  const run = state.run;
  if (snapshot?.tag || !run) return 6;
  if (run.first_player === 1 && board.turn === 1) return 99;
  const usable =
    run.challenge_level === -1
      ? []
      : run.curses?.includes("relic_seal")
        ? unsealedArtifacts(run)
        : run.artifacts || [];
  // Copies of a relic that count; a Magic Mirror or Copycat Mirror copying it adds one.
  const copies = (key) =>
    usable.filter((x) => x === key).length +
    (run.mirror_copy === key &&
    (usable.includes("magic_mirror") || usable.includes("copycat_mirror"))
      ? 1
      : 0);
  const relics = Math.max(
    0,
    (copies("cursed_starving_library") ? 3 : 6) +
      3 * copies("deep_pockets") +
      2 * copies("endless_archive") -
      2 * copies("mass_grave") -
      2 * copies("cursed_empty_hand_pact") -
      4 * copies("cursed_crowded_crypt"),
  );
  const limiters = (run.curses || []).filter(
    (x) => x === "hand_limiter",
  ).length;
  return limiters
    ? Math.max(0, relics - (run.challenge_level >= 2 ? 3 : 2) * limiters)
    : relics;
}

const lpPulseAnimations = new WeakMap();
// Brief highlight of a player's LP number when it changes (skipped in compatibility mode and for reduced motion).
function pulseDuelLP(player, owner) {
  if (
    compatibilityEnabled() ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const life = document.querySelector(
    player === 1
      ? ".lpbar .life.enemy strong"
      : ".lpbar .life:not(.enemy) strong",
  );
  if (!life) return;
  lpPulseAnimations.get(life)?.cancel();
  const animation = life.animate(
    [
      { transform: "scale(1) rotate(0deg)" },
      { transform: "scale(1.22) rotate(-4deg) translateX(-1px)", offset: 0.38 },
      { transform: "scale(.96) rotate(3deg) translateX(1px)", offset: 0.72 },
      { transform: "scale(1) rotate(0deg)" },
    ],
    { duration: 300, easing: "cubic-bezier(.2,.8,.25,1)" },
  );
  lpPulseAnimations.set(life, animation);
  trackDuelAnimation(
    owner,
    animationSettled(animation).then(() => {
      animation.cancel();
      if (lpPulseAnimations.get(life) === animation)
        lpPulseAnimations.delete(life);
    }),
  );
}
// The Fusion Summon cutscene: the materials fly together into the summoned monster.
async function playFusionSummonAnimation(cue, field, owner) {
  const materials = (
      cue.materials?.length
        ? cue.materials
        : (cue.materialCards || []).map((material) => material.code)
    )
      .filter(
        (code) =>
          Number(code) > 0 && Number(owner.data?.[Number(code)]?.type) & 1,
      )
      .slice(0, 5),
    reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const box = pageRect(field);
  if (!box.width || !box.height) return;
  const duelMain = field.closest(".duel-main");
  duelMain?.classList.add("fusion-animating");
  document.body.classList.add("fusion-animating");
  const hiddenMaterials = [];
  for (const material of cue.materialCards || []) {
    const node =
      material.location === L.MZONE
        ? document.querySelector(
            `[data-zone="${material.controller},${material.location},${material.sequence}"]`,
          )
        : material.location === L.HAND
          ? document.querySelector(
              `${material.controller === 0 ? ".hand" : ".enemy-hand"} [data-hand="${material.sequence}"]`,
            )
          : null;
    if (node) {
      hiddenMaterials.push([node, node.style.visibility]);
      node.style.visibility = "hidden";
    }
  }
  const target =
    cue.card &&
    document.querySelector(
      '[data-zone=\"' +
        cue.card.controller +
        "," +
        cue.card.location +
        "," +
        cue.card.sequence +
        '\"]',
    );
  const targetImage = target?.querySelector("img"),
    oldVisibility = targetImage?.style.visibility;
  if (targetImage) targetImage.style.visibility = "hidden";
  target?.classList.add("fusion-summon-target");
  const overlay = document.createElement("div");
  Object.assign(overlay.style, {
    position: "fixed",
    left: box.left + "px",
    top: box.top + "px",
    width: box.width + "px",
    height: box.height + "px",
    zIndex: 500,
    pointerEvents: "none",
    overflow: "visible",
    perspective: compatibilityEnabled() ? "none" : "900px",
  });
  document.body.append(overlay);
  const animations = [];
  try {
    // The wait below is wall-clock time; fit the slowed animations inside it so the result card shows.
    const radius = Math.min(box.width * 0.2, box.height * 0.3, 165),
      width = Math.min(112, Math.max(54, box.width * 0.11)),
      duration = reduced ? 720 : 2000,
      span = wallMs(duration);
    // Puts a material card on the circle around the centre at `angle`, turned back upright, at `scale`.
    const materialTransform = (angle, scale) =>
      "translate(-50%,-50%) rotate(" +
      angle +
      "deg) translateX(" +
      radius +
      "px) rotate(" +
      -angle +
      "deg) scale(" +
      scale +
      ")";
    materials.forEach((code, index) => {
      const angle = (360 * index) / materials.length - 90,
        cardEl = document.createElement("img");
      cardEl.alt = "Fusion material";
      cardEl.src = code ? image(code) : "assets/card-back.jpg";
      Object.assign(cardEl.style, {
        position: "absolute",
        left: "50%",
        top: "50%",
        width: width + "px",
        aspectRatio: "421 / 614",
        objectFit: "cover",
        border: "2px solid #e2c77e",
        borderRadius: "5px",
        boxShadow: "0 8px 22px #000b",
        backfaceVisibility: "hidden",
        transformOrigin: "center",
      });
      overlay.append(cardEl);
      const anim = cardEl.animate(
        reduced
          ? [
              { opacity: 0, transform: materialTransform(angle, 1), offset: 0 },
              {
                opacity: 1,
                transform: materialTransform(angle, 1),
                offset: 0.12,
              },
              {
                opacity: 1,
                transform: materialTransform(angle, 1),
                offset: 0.48,
              },
              {
                opacity: 0,
                transform: "translate(-50%,-50%) scale(.8)",
                offset: 0.56,
              },
              {
                opacity: 0,
                transform: "translate(-50%,-50%) scale(.8)",
                offset: 1,
              },
            ]
          : [
              {
                opacity: 0,
                transform: materialTransform(angle, 0.76),
                offset: 0,
              },
              {
                opacity: 1,
                transform: materialTransform(angle, 1),
                offset: 0.08,
              },
              {
                opacity: 1,
                transform: materialTransform(angle + 360, 1),
                offset: 0.68,
              },
              {
                opacity: 1,
                transform: "translate(-50%,-50%) scale(.82)",
                offset: 0.78,
              },
              {
                opacity: 0,
                transform: "translate(-50%,-50%) scale(.04)",
                offset: 0.95,
              },
              {
                opacity: 0,
                transform: "translate(-50%,-50%) scale(.04)",
                offset: 1,
              },
            ],
        {
          duration: span,
          easing: "cubic-bezier(.45,.05,.55,.95)",
          fill: "both",
        },
      );
      animations.push(anim);
    });
    const flash = document.createElement("div");
    Object.assign(flash.style, {
      position: "absolute",
      inset: 0,
      opacity: 0,
      background:
        "radial-gradient(ellipse at center,#fff 0%,#e9fdffdd 9%,#b9f4ff77 24%,transparent 62%)",
    });
    overlay.append(flash);
    animations.push(
      flash.animate(
        reduced
          ? [
              { opacity: 0, offset: 0 },
              { opacity: 0, offset: 0.48 },
              { opacity: 1, offset: 0.55 },
              { opacity: 0.35, offset: 0.63 },
              { opacity: 0, offset: 1 },
            ]
          : [
              { opacity: 0, offset: 0 },
              { opacity: 0, offset: 0.77 },
              { opacity: 1, offset: 0.8 },
              { opacity: 0.42, offset: 0.84 },
              { opacity: 0, offset: 1 },
            ],
        { duration: span, easing: "ease-out", fill: "both" },
      ),
    );
    const result = document.createElement("img");
    result.alt = "Fusion Monster";
    result.src = image(cue.code);
    Object.assign(result.style, {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: Math.min(width * 1.28, 145) + "px",
      aspectRatio: "421 / 614",
      objectFit: "cover",
      border: "2px solid #e2c77e",
      borderRadius: "6px",
      boxShadow: "0 0 38px #83edffcc,0 12px 28px #000c",
      opacity: 0,
      backfaceVisibility: "hidden",
      transformOrigin: "center",
    });
    overlay.append(result);
    // Compatibility mode reveals the result flat: no 3D turn (Firefox flicker).
    const flip = (deg) => (compatibilityEnabled() ? "" : ` rotateY(${deg}deg)`);
    animations.push(
      result.animate(
        reduced
          ? [
              {
                opacity: 0,
                transform: "translate(-50%,-50%) scale(.92)",
                offset: 0,
              },
              {
                opacity: 0,
                transform: "translate(-50%,-50%) scale(.92)",
                offset: 0.9,
              },
              {
                opacity: 1,
                transform: "translate(-50%,-50%) scale(1)",
                offset: 0.98,
              },
              {
                opacity: 1,
                transform: "translate(-50%,-50%) scale(1)",
                offset: 1,
              },
            ]
          : [
              {
                opacity: 0,
                transform: "translate(-50%,-50%) scale(.78)" + flip(90),
                offset: 0,
              },
              {
                opacity: 0,
                transform: "translate(-50%,-50%) scale(.78)" + flip(90),
                offset: 0.95,
              },
              {
                opacity: 1,
                transform: "translate(-50%,-50%) scale(1)" + flip(0),
                offset: 0.99,
              },
              {
                opacity: 1,
                transform: "translate(-50%,-50%) scale(1)" + flip(0),
                offset: 1,
              },
            ],
        { duration: span, easing: "cubic-bezier(.16,.84,.24,1)", fill: "both" },
      ),
    );
    let remaining = duration;
    while (remaining > 0 && engine === owner && screen === "duel") {
      const step = Math.min(100, remaining);
      await duelDelay(step);
      remaining -= step;
    }
  } finally {
    for (const animation of animations)
      try {
        animation.cancel();
      } catch {}
    overlay.remove();
    if (targetImage) targetImage.style.visibility = oldVisibility;
    for (const [node, visibility] of hiddenMaterials)
      node.style.visibility = visibility;
    target?.classList.remove("fusion-summon-target");
    duelMain?.classList.remove("fusion-animating");
    document.body.classList.remove("fusion-animating");
  }
}
// Wall-clock time each cue holds the duel; these values set duel pace. Effects that
// outlast them run in the background (_legacy/tests/android/test_duel_cue_pacing.cjs guards this).
// Every action plays at the opponent's pace; with Faster Animations your own actions use
// the quicker pace (quick), never slower than the opponent's.
function cueWindow(cue, quick) {
  const cpu =
    cue.kind === "phase"
      ? [1, 2].includes(Number(cue.phase))
        ? 30
        : 24
      : cue.kind === "turn"
        ? 120
        : cue.kind === "draw"
          ? 35
          : cue.kind === "move"
            ? 120
            : 300;
  return (
    (snapshot?.finished && cue.kind === "attack" ? 120 : 0) +
    (cue.cpuBattleEntry ? 350 : 0) +
    1.2 * (quick ? Math.min(cpu, cue.kind === "attack" ? 180 : 70) : cpu)
  );
}

// The board element of the zone a cue's card is in (data-zone="controller,location,sequence").
const cueZone = (entry) =>
  entry &&
  document.querySelector(
    `[data-zone="${entry.controller},${entry.location},${entry.sequence}"]`,
  );

// Where a cue's card is on screen: a field zone, a pile, or (for flights) a hand row.
function cueAnchor(entry, { hand = true } = {}) {
  if (!entry) return null;
  if ([L.MZONE, L.SZONE].includes(entry.location)) return cueZone(entry);
  if (entry.location === L.HAND)
    return hand
      ? document.querySelector(entry.controller === 0 ? ".hand" : ".enemy-hand")
      : null;
  const pile =
    {
      [L.DECK]: "deck",
      [L.GRAVE]: "grave",
      [L.REMOVED]: "banished",
      [L.EXTRA]: "extra",
    }[entry.location] ||
    (entry.location === 0 &&
    engine?.riteVault?.[entry.controller ? 1 : 0]?.includes(Number(entry.code))
      ? "extra"
      : null); // Thousand-Hand Rite: from its Extra Deck
  return pile
    ? document.querySelector(`[data-pile="${entry.controller},${pile}"]`)
    : null;
}

// The floating chain button sits outside the board, so it shakes along with it.
function shakeBoard(options) {
  return [
    document.querySelector(".duel"),
    document.querySelector(".floating-chain-control"),
  ]
    .filter(Boolean)
    .map((el) => shake(el, options))
    .filter(Boolean);
}

// Background effects still finish before the victory settlement reads the board.
function trackMotion(owner, ...effects) {
  const list = effects.flat().filter(Boolean);
  if (list.length)
    trackDuelAnimation(
      owner,
      Promise.all(
        list.map((x) =>
          x?.finished
            ? animationSettled(x)
            : Promise.resolve(x).catch(() => {}),
        ),
      ).then(() => {}),
    );
}

// Declared before the boot code's top-level await, which may start a test duel (a later const would not exist yet).
const relicShown = new Map(); // relic key -> until when its picture counts as just shown (playCue)
// Plays the queued engine cues (summons, attacks, chain links, damage, ...) one after another as animations.
async function playDuelCues(playerAction = false, answered = false) {
  // Summon Cut-ins off (Settings → Effects, itch.io request; user 2026-11-22): no Fusion Summon or signature cut-in, and the
  // legendary summon below is skipped, so those monsters land with the normal summon effect.
  const presentationOwner = engine,
    cues = compactLifeBursts(engine.visuals.splice(0)).filter(
      (next) =>
        effectOn("cutins") ||
        (next.kind !== "fusion-summon" && next.kind !== "signature-summon"),
    ),
    fusionCue = cues.find((next) => next.kind === "fusion-summon"),
    legendaryShown = new Set(),
    quick = playerAction && !!state.settings?.fasterAnimations;
  // A summon plays over the board, so the prompt the player just answered leaves first.
  if (
    fusionCue ||
    (answered &&
      cues.some(
        (next) => next.kind === "summon" || next.kind === "signature-summon",
      ))
  ) {
    for (const prompt of document.querySelectorAll(
      ".duel-main .selection-dialog,.duel-main .field-selection,.duel-main .return-prompt,.duel-main .reaction-prompt,.duel-main .field-reaction,.duel-main .reaction-picker,.duel-main .reaction-orb,.duel-main>.prompt",
    ))
      prompt.remove();
  }
  const merged = new Set();
  for (const [index, cue] of cues.entries()) {
    if (merged.has(cue)) continue;
    if (
      fusionCue &&
      cue.kind === "summon" &&
      Number(cue.code) === Number(fusionCue.code)
    )
      continue;
    if (fusionCue && cue.kind === "move") {
      const targetMove =
        Number(cue.code) === Number(fusionCue.code) &&
        cue.from?.location === L.EXTRA &&
        cue.to?.location === L.MZONE;
      const materialMove = (fusionCue.materialCards || []).some(
        (material) =>
          Number(material.code) === Number(cue.code) &&
          material.controller === cue.from?.controller &&
          material.location === cue.from?.location &&
          material.sequence === cue.from?.sequence,
      );
      if (targetMove || materialMove) continue;
    }
    await waitForInspection();
    if (
      engine !== presentationOwner ||
      screen !== "duel" ||
      document.querySelector(".exodia-finale")
    )
      break;
    const field = document.querySelector(".field-wrap");
    if (!field) break;
    if (
      document.hidden &&
      !tagUI &&
      state.settings.pauseWhenHidden === false &&
      !["reveal", "coin", "dice"].includes(cue.kind)
    )
      continue;
    // Discord Dec 16 (yoyoXD), user Dec 19: a card the opponent summons or activates shows in the inspection area by itself.
    if (
      cue.card?.controller === 1 &&
      Number(cue.code) &&
      (cue.kind === "summon" ||
        cue.kind === "fusion-summon" ||
        (cue.kind === "chain" && cue.stage === "activate"))
    )
      setPreview(cue.code, {
        dataset: { zone: [1, cue.card.location, cue.card.sequence].join(",") },
      });
    if (
      !(await playDuelCue(cue, {
        field,
        playerAction,
        quick,
        owner: presentationOwner,
        legendaryShown,
        previous: cues.slice(0, index),
        next: cues.slice(index + 1),
        merged,
      }))
    )
      break;
  }
  if (engine !== presentationOwner || screen !== "duel") {
    retireChainPanel();
    return;
  }
  // Chain markers stay on their cards only while the chain is open.
  if (!engine.activeChain?.length) {
    clearChainLinks(document);
    juice.clearChain();
  }
  // The chain panel bridges the brief automatic hand-off between chain steps. A closed
  // chain, or a decision for the player, puts it away so it never covers a prompt.
  if (chainPanel) {
    const pending = engine.pending,
      decision =
        pending?.player === 0 &&
        !automaticChainResponse(pending, !offerChain(pending), M, R);
    if (!engine.activeChain?.length || decision) retireChainPanel();
    else {
      clearTimeout(chainPanel.timer);
      chainPanel.timer = setTimeout(retireChainPanel, 700);
    }
  }
  if (playerAction) await updateCoinMilestones();
  else void updateCoinMilestones();
  if (snapshot?.finished) await finishDuelAnimations(presentationOwner);
}

// One cue. Returns false when the duel view changed and presentation must stop.
// The full-screen summon of a legendary monster (legendary-summon.js), when Summon Cut-ins are on. True when it played.
function legendaryCutIn(code, field, owner, reduced) {
  if (!effectOn("cutins")) return Promise.resolve(false);
  return playLegendarySummon(code, {
    field,
    image: standardImage, // only the art shows, the same in every Card Style
    sound: duelSound,
    voice: juice.summonVoice,
    music: (name) => summonTrack(name, code),
    extra: (c) => modSummonTheme(c, (x) => card(x)?.name || engine.name(x)),
    paused: inspectionPaused,
    active: () =>
      engine === owner &&
      screen === "duel" &&
      !(document.hidden && !tagUI && state.settings.pauseWhenHidden === false),
    reduced,
  });
}
// Waits for the turn and phase banners (they fade on their own clock, about a second) so the card is not hidden behind
// "YOUR TURN" when the Standby Phase asks at once. Never holds up the presentation or the prompt.
async function showForcedSource(code, reduced) {
  const owner = engine;
  for (
    let i = 0;
    i < 30 && document.querySelector(".field-wrap .duel-cue");
    i++
  )
    await new Promise((resolve) => setTimeout(resolve, 60));
  if (engine !== owner || screen !== "duel") return;
  forcedSourceArt({
    field: document.querySelector(".field-wrap"),
    src: image(code),
    name: card(code)?.name || engine.name(code),
    reduced,
  });
}
// Plays one cue: dispatches by cue type to the chain, life or board animation helpers; `next`/`merged` let neighbouring cues combine.
async function playDuelCue(
  cue,
  {
    field,
    playerAction,
    quick = false,
    owner,
    legendaryShown,
    previous = [],
    next = [],
    merged = new Set(),
  },
) {
  const motion = motionPreferences(),
    reduced = motion.reduced;
  // Any other board action takes the centre stage back from the chain panel.
  if (
    chainPanel &&
    ![
      "chain",
      "effect-action",
      "flip-reveal",
      "flip-hide",
      "relic",
      "relic-ask",
      "forced-source",
    ].includes(cue.kind) &&
    !cue.excavation
  )
    retireChainPanel();
  // A Fusion Summon's own summon cue is skipped for this cut-in, so a legendary Fusion Monster (Blue-Eyes Ultimate
  // Dragon, every Fusion with 3000+ ATK: user, 2026-11-23) gets its legendary summon right after it.
  if (cue.kind === "fusion-summon") {
    duelSfx.cue(cue);
    await playFusionSummonAnimation(cue, field, owner);
    if (
      !legendaryShown.has(cue.code) &&
      (await legendaryCutIn(cue.code, field, owner, reduced))
    )
      legendaryShown.add(cue.code);
    return true;
  }
  if (cue.kind === "flip-reveal") {
    const entry = cue.card;
    // Blindfold (masked-monsters.js): the cue has no code, and reading it from the field would show the monster (Dec 25).
    if (engine.maskedMonsters?.isMasked(entry, L)) return true;
    const zone = cueZone(entry),
      live =
        entry &&
        engine.query(entry.controller, entry.location)?.[entry.sequence],
      code =
        Number(cue.code) ||
        Number(live?.code) ||
        Number(zone?.dataset.code) ||
        0,
      img = zone?.querySelector("img");
    if (zone && img && code) {
      zone.classList.remove("empty");
      zone.dataset.code = String(code);
      zone.dataset.preview = String(code);
      img.alt = card(code)?.name || "Revealed card";
      const src = image(code);
      if (img.getAttribute("src") !== src) {
        duelSfx.cue(cue);
        trackMotion(owner, flipCard(img, src, { reduced }));
      }
    }
    return true;
  }
  // The flip-reveal swapped the zone's own image, so turning face-down again must swap it back.
  if (cue.kind === "flip-hide") {
    const img = cueZone(cue.card)?.querySelector("img"),
      back = backFor(
        cue.card?.controller,
        cue.card?.location,
        cue.card?.sequence,
      );
    if (img && (img.dataset.flipTo || img.getAttribute("src")) !== back) {
      duelSfx.cue(cue);
      trackMotion(owner, flipCard(img, back, { reduced }));
    }
    return true;
  }
  if (cue.kind === "lethal-hit") {
    // One impact: the damage that follows lands now, with a single heavy shake and its number.
    const hit =
      next.find(
        (next) =>
          next.kind === "lp" && next.player === cue.player && next.amount < 0,
      ) ||
      next.find((next) => next.kind === "lp" && next.player === cue.player);
    if (hit) merged.add(hit);
    const life = document.querySelector(
      cue.player === 1
        ? ".life.enemy .life-value, .life.enemy strong"
        : ".life .life-value, .life strong",
    );
    if (hit) playLifeCue(hit, { field, owner, motion, lethal: true });
    else duelSfx.cue(cue);
    if (life && !reduced) {
      if (!hit) {
        if (!compatibilityEnabled())
          trackMotion(owner, shakeBoard({ strength: 6, duration: 380 }));
        trackMotion(
          owner,
          lifeImpact(life.closest(".life"), field, {
            player: cue.player,
            heavy: true,
            ...motion,
          }),
        );
      }
      const animation = life.animate(
        [
          {
            filter: "brightness(1)",
            textShadow: "0 0 0 transparent",
            transform: "scale(1)",
          },
          {
            filter: "brightness(1.8)",
            textShadow: "0 0 18px #ff583f",
            transform: "scale(1.13)",
          },
          {
            filter: "brightness(1)",
            textShadow: "0 0 0 transparent",
            transform: "scale(1)",
          },
        ],
        { duration: 520, easing: "ease-out" },
      );
      await animationSettled(animation);
      animation.cancel();
    }
    return true;
  }
  if (cue.kind === "signature-summon") {
    if (!legendaryShown.has(cue.code) && !reduced) {
      const zone = cueZone(cue.card);
      if (zone) {
        duelSfx.cue(cue);
        trackMotion(
          owner,
          summonImpact(zone, {
            method: "special",
            color: "#75e7ff",
            animateCard: false,
            ...motion,
          }),
        );
        const animation = zone.animate(
          [
            { boxShadow: "0 0 0 transparent", filter: "brightness(1)" },
            { boxShadow: "0 0 24px 5px #75e7ff", filter: "brightness(1.35)" },
            { boxShadow: "0 0 0 transparent", filter: "brightness(1)" },
          ],
          { duration: 620, easing: "ease-out" },
        );
        await animationSettled(animation);
        animation.cancel();
      }
    }
    return true;
  }
  if (
    cue.kind === "summon" &&
    (await legendaryCutIn(cue.code, field, owner, reduced))
  ) {
    legendaryShown.add(cue.code);
    return true;
  }
  // Secret (time-wizard-growth.js): the shopkeeper's giggle, on the device of the player it happened to.
  if (cue.kind === "giggle") {
    if (cue.player === 0) playUISound("shopkeeper-laugh.mp3", { spoken: true });
    return true;
  }
  if (cue.kind === "mod-event") {
    modDuelEvent(cue.index);
    return true;
  } // a mod's in-duel event (mod_events.duel_lua)
  // flag Dec 7 (05f83c7b2d): a relic of the opponent's (Relic Mirror copies) flashes in the opponent's strip and never spends the player's own.
  if (cue.kind === "relic-ask" && cue.player === 1) return true;
  // Every relic that acts shows its picture over the board, game and mod relics alike, the opponent's copies too (user,
  // Dec 12: "make every relic that "activates" display it's image when it activates. Make this a rule for all relics that
  // activate"; mod relics since earlier that day). A relic acts when its script sends the relic hint (passives.feedback;
  // _legacy/tests/game/test_relic_art_every_activation_dec12.py keeps every acting relic sending one). Once a second at most, so one
  // activation never shows it twice, and a relic whose prompt just showed its picture does not show it again as it acts.
  if (cue.kind === "relic") {
    const enemy = cue.player === 1,
      info = content.artifactInfo?.[cue.relic],
      now = performance.now();
    if (info && now > (relicShown.get(cue.relic) ?? -Infinity)) {
      relicShown.set(cue.relic, now + 1000);
      await relicAskArt(field, {
        src: relicImage(info.art),
        name: content.artifacts?.[cue.relic]?.[0] || "",
        reduced,
      });
    }
    if (!enemy && onceRelic(cue.relic) && !relicUsed(cue.relic))
      markRelicUsed(cue.relic);
    pulseRelic(app, cue.relic, enemy);
    return true;
  }
  // A mandatory effect's card choice: its card pops up for 2 seconds without holding up the prompt (selection-feedback.js).
  if (cue.kind === "forced-source") {
    if (cue.player === 0 && cue.code) void showForcedSource(cue.code, reduced);
    return true;
  }
  if (cue.kind === "relic-ask") {
    relicUsedSet().add("ask:" + cue.relic);
    relicShown.set(cue.relic, performance.now() + 30000);
    const info = content.artifactInfo?.[cue.relic];
    if (info)
      await relicAskArt(field, {
        src: relicImage(info.art),
        name: content.artifacts?.[cue.relic]?.[0] || "",
        reduced,
      });
    return true;
  }
  if (cue.kind === "chain") return playChainCue(cue, { field, owner, motion });
  if (cue.kind === "effect-action" || cue.excavation) {
    duelSfx.cue(cue);
    if (cue.negated)
      for (const entry of cue.cards || [])
        trackDuelAnimation(owner, negateCard(cueZone(entry), reduced));
    if (cue.text === "Deck shuffled" && cue.player != null)
      trackMotion(
        owner,
        shufflePile(
          document.querySelector(`[data-pile="${cue.player},deck"]`),
          { reduced },
        ),
      );
    const feedback = playEffectFeedback(cue, {
      field,
      image,
      esc,
      reduced,
      fast: cue.player === 1,
    });
    if (cue.statChange) trackDuelAnimation(owner, feedback);
    else await feedback;
    return true;
  }
  // The hand pick already shows the revealed cards; when it lists only some (Amazoness Chain Master picks monsters), show the whole hand first (Discord 2026-11-10).
  if (
    cue.kind === "reveal" &&
    !cue.public &&
    engine.pending?.type === M.SELECT_CARD &&
    engine.pending.selects?.some(
      (entry) => entry.controller !== 0 && entry.location === L.HAND,
    ) &&
    revealInPick(cue.cards, engine.pending.selects)
  )
    return true;
  if (cue.kind === "reveal") {
    duelSfx.cue(cue);
    dialog(
      cue.text,
      revealedCardsMarkup(
        cue.cards.map((entry) => entry.code),
        revealedCardsUi,
      ),
    );
    // With Millennium Puzzlebox or Autobattle nobody has to be there to close it (Mars92, Discord Dec 27).
    const hold = tagUI?.watching
        ? tagUI.revealHold()
        : cpuPlaysDuel()
          ? CPU_REVEAL_MS
          : null,
      shut =
        hold == null
          ? 0
          : setTimeout(() => {
              if (modal.open) modal.close();
            }, hold);
    await new Promise((resolve) =>
      modal.addEventListener("close", resolve, { once: true }),
    );
    clearTimeout(shut);
    return true;
  } // Watching (watch-duel.js): the revealed cards close by themselves while playing
  if (cue.kind === "dice" || cue.kind === "coin") {
    // Nothing competes with a toss: the prompt that called it, other prompts, banners and the
    // chain panel stay hidden until it lands (mobile.css: body.toss-animating).
    retireChainPanel();
    document.body.classList.add("toss-animating");
    // flag Dec 8: Dice Jar-style effects roll one die per player as two tosses; they land together, each captioned with
    // whose die it is, so a reroll relic is used knowing who rolled what.
    const pair = tossPair(cue, next);
    if (pair) merged.add(pair);
    cue = diceOwners(cue, pair);
    // A relic's own toss (Jester's Coin) plays at once, and every toss with Automatic Coins and Dice or while the CPU
    // plays for you (Mars92, Discord Dec 27); only other solo card tosses wait for your tap,
    // because in Tag a tap nobody knows they owe leaves one player's screen stuck.
    // Your CPU partner's tosses in a Free Duels Tag Duel play at once too.
    try {
      if (
        (cue.player === 0 || pair?.player === 0) &&
        !cue.relic &&
        !state.settings.autoToss &&
        !cpuPlaysDuel() &&
        !tagUI &&
        !(sandbox?.tag && owner.activeSeats?.[0] === 1) &&
        !(await waitForTossStart(
          field,
          cue.wheel ? "wheel" : cue.kind,
          () => screen === "duel" && engine === owner,
        ))
      )
        return false;
      const options = {
        wait: duelDelay,
        active: () => screen === "duel" && engine === owner,
        sound: duelSound,
        owners: cue.owners,
      };
      await (cue.wheel
        ? playWheelSpin(field, cue.results, options)
        : play3DToss(field, cue.kind, cue.results, options));
    } finally {
      document.body.classList.remove("toss-animating");
    }
    return true;
  }
  if (cue.kind === "lp") {
    playLifeCue(cue, { field, owner, motion });
    return true;
  }
  return playBoardCue(cue, {
    field,
    playerAction,
    quick,
    owner,
    motion,
    share: summonShare(cue, next, engine.pending) * discardShare(cue, previous),
  });
}

// One chain panel stays up while chain cues follow one another, so an activation and its
// resolution read as one steady banner that updates in place instead of blinking twice.
let chainPanel = null;
// Fades out and removes the chain panel after the chain has resolved.
function retireChainPanel() {
  const panel = chainPanel;
  chainPanel = null;
  if (!panel) return;
  clearTimeout(panel.timer);
  if (!panel.el.isConnected) return;
  const opacity = Number(getComputedStyle(panel.el).opacity);
  panel.el.getAnimations().forEach((a) => a.cancel());
  panel.el
    .animate(
      [{ opacity: Number.isFinite(opacity) ? opacity : 1 }, { opacity: 0 }],
      { duration: wallMs(160), fill: "forwards" },
    )
    .finished.catch(() => {})
    .finally(() => panel.el.remove());
}

// Chain link: a numbered marker on the activating card until the link resolves.
async function playChainCue(cue, { field, owner, motion }) {
  const reduced = motion.reduced,
    color = activationColor(engine.data?.[Number(cue.code)]?.type),
    anchor = cueAnchor(cue.card, { hand: false });
  duelSfx.cue(cue);
  // Link numbers only matter once something chains: link 1 stays unnumbered until link 2.
  if (cue.stage === "activate") {
    if (anchor)
      trackMotion(
        owner,
        showChainLink(anchor, cue.link, {
          color,
          quiet: cue.link === 1,
          ...motion,
        }),
      );
    if (cue.link > 1) revealChainLinks(document, { reduced });
    juice.chainLink(anchor, cue.link);
  } else
    resolveChainLink(document, cue.link, {
      negated: cue.stage === "negated",
      reduced,
    });
  const stage =
    cue.stage === "resolve"
      ? "Resolving"
      : cue.stage === "negated"
        ? "Negated"
        : "Activated";
  let panel =
    chainPanel?.el.isConnected &&
    chainPanel.field === field &&
    chainPanel.owner === owner
      ? chainPanel
      : null;
  if (panel) {
    clearTimeout(panel.timer);
    const img = panel.el.querySelector("img"),
      src = image(cue.code);
    if (img.getAttribute("src") !== src) img.src = src;
    panel.el.querySelector("b").textContent = `⛓ Chain ${cue.link}`;
    panel.el.querySelector("strong").textContent = cue.text;
    panel.el.querySelector("small").textContent = stage;
    panel.el.style.setProperty("--fx-color", color);
  } else {
    retireChainPanel();
    const el = document.createElement("div");
    el.className = "duel-cue chain-cue";
    el.setAttribute("role", "status");
    el.style.setProperty("--fx-color", color);
    el.innerHTML = `<img src="${image(cue.code)}" alt=""><div><b>⛓ Chain ${cue.link}</b><strong>${esc(cue.text)}</strong><small>${stage}</small></div>`;
    field.append(el);
    if (!reduced)
      el.animate(
        [
          { opacity: 0, transform: "scale(.94)" },
          { opacity: 1, transform: "scale(1)" },
        ],
        180,
      );
    panel = chainPanel = { el, field, owner, timer: 0 };
  }
  if (cue.stage === "negated") {
    const zone = cueZone(cue.card),
      subject =
        zone && Number(zone.dataset.code) === cue.code ? zone : panel.el;
    trackDuelAnimation(owner, negateCard(subject, reduced));
    trackMotion(
      owner,
      negationSlash(
        subject === panel.el ? panel.el.querySelector("img") : subject,
        { reduced },
      ),
    );
  }
  // The opponent's chain pace is also the quicker one, so it applies to every chain step.
  await duelDelay(cue.stage === "resolve" ? 350 : 250);
  return true;
}

// LP change: floating amount sized by the amount, life-bar flash and a glow at that player's side. Never
// blocks. From 1000 damage the board shakes, harder for bigger blows; exact lethal (lethal: played by the
// lethal-hit cue) is a clean blade cut instead. A blow that takes the opponent's last LP starts a finisher
// (juice.js), which finishDuelAnimations waits for. A blow the player survives at 0 LP (cue.survived: Phoenix Feather gave
// LP back right after it, duel.js zeroBlows) is an ordinary hit: no KO portrait, no finisher (flag Dec 10, 783c080d).
function playLifeCue(cue, { field, owner, motion, lethal = false }) {
  const damage = cue.amount < 0 ? -cue.amount : 0,
    tier = damage ? juice.damageTier(damage) : 0,
    perfect =
      lethal ||
      (cue.player === 1 &&
        damage > 0 &&
        damage === cue.before &&
        !cue.survived);
  const el = document.createElement("div");
  el.className =
    "float-lp " + (cue.player ? "enemy " : "") + (cue.amount > 0 ? "heal" : "");
  el.textContent =
    cue.amount < 0
      ? "-" + statText(-cue.amount)
      : (cue.amount > 0 ? "+" : "") + cue.amount;
  juice.scaleNumber(el, Math.abs(cue.amount), cue.amount > 0);
  pulseDuelLP(cue.player, owner);
  duelSfx.cue(cue);
  const life = document.querySelector(
    cue.player === 1 ? ".lpbar .life.enemy" : ".lpbar .life:not(.enemy)",
  );
  if (life && !motion.reduced)
    trackMotion(
      owner,
      lifeImpact(life, field, {
        player: cue.player,
        heal: cue.amount > 0,
        heavy: lethal || !!cue.directDamage || cue.amount <= -2000,
        lite: motion.lite || (!!cue.cost && !lethal),
      }),
    );
  if (
    tier >= 3 &&
    !perfect &&
    !compatibilityEnabled() &&
    !motion.reduced &&
    !motion.lite
  ) {
    const impacts = shakeBoard({
      strength: [5, 8, 11][tier - 3],
      duration: wallMs([300, 380, 480][tier - 3]),
    });
    trackDuelAnimation(
      owner,
      Promise.all(impacts.map((a) => animationSettled(a))).then(() =>
        impacts.forEach((a) => a.cancel()),
      ),
    );
  }
  if (damage && !cue.cost)
    juice.hit(cue.player, damage, cue.before, !!cue.survived);
  else if (cue.amount > 0) juice.heal(cue.player, cue.amount);
  const rect = pageRect(field),
    nearby = document.querySelectorAll(
      ".float-lp" + (cue.player ? ".enemy" : ":not(.enemy)"),
    ).length,
    lane = nearby % 3,
    delay = lane * 100 + Math.random() * 70;
  Object.assign(el.style, {
    position: "fixed",
    left:
      rect.left +
      rect.width * (0.4 + lane * 0.1 + (Math.random() - 0.5) * 0.025) +
      "px",
    top:
      rect.top +
      rect.height * (cue.player ? 0.23 : 0.68) +
      (Math.random() - 0.5) * 18 +
      "px",
    zIndex: 250,
    animationDelay: delay + "ms",
    animationFillMode: "both",
  });
  document.body.append(el);
  trackDuelAnimation(
    owner,
    duelDelay(1800 + delay).then(() => el.remove()),
  );
}

// Board cues: turns, phases, summons, sets, attacks, draws and moves. `share` shortens the group summons (summon-pace.js).
async function playBoardCue(
  cue,
  { field, playerAction, quick, owner, motion, share = 1 },
) {
  const reduced = motion.reduced,
    pace = share * cueWindow(cue, quick),
    removal = cue.kind === "move" ? removalKind(cue.reason) : null,
    cueAnimations = [];
  let label = ["set", "summon", "attack", "move", "draw"].includes(cue.kind)
      ? ""
      : cue.text || "",
    beam,
    moving,
    caption,
    drawn,
    attackNodes = [];
  duelSfx.cue(cue, removal);
  if (lesson && cue.kind === "turn") lesson.turnPlayer = cue.player;
  // A Free Duels Tag Duel names whoever is up, except your own turn.
  const freeTag = snapshot.freeTag,
    tagUp = freeTag && !(cue.player === 0 && !freeTag.activeSeats[0]);
  if (cue.kind === "turn")
    label = snapshot.tag
      ? `${snapshot.tag.names[cue.player][snapshot.tag.activeSeats[cue.player]]}’S TURN`
      : tagUp
        ? `${freeTag.names[cue.player][freeTag.activeSeats[cue.player]]}’S TURN`
        : cue.player === 0
          ? "YOUR TURN"
          : "OPPONENT’S TURN";
  if (cue.kind === "phase") {
    label = phaseName(cue.phase);
    trackMotion(
      owner,
      phaseGlint(
        document.querySelector(
          `.phases [data-phase="${cue.phase >= PHASE_BATTLE_START && cue.phase < PHASE_MAIN2 ? PHASE_BATTLE_START : cue.phase}"]`,
        ),
        { reduced },
      ),
    );
    if (lesson) await lessonPhase(cue);
  }
  // Banners fade on their own clock. Rapid CPU phase steps only light the phase strip.
  if (label && (cue.kind !== "phase" || playerAction || cue.cpuBattleEntry)) {
    const el = document.createElement("div");
    el.className = "duel-cue" + (cue.kind === "turn" ? " turn-cue" : "");
    el.textContent = label;
    if (cue.kind === "turn")
      el.insertAdjacentHTML(
        "beforeend",
        '<i class="cue-sweep" aria-hidden="true"></i>',
      );
    trackMotion(
      owner,
      showBanner(field, el, {
        visibleMs: Math.max(
          pace,
          cue.kind === "turn" ? 950 : cue.kind === "phase" ? 700 : 1100,
        ),
        priority: cue.kind === "turn" ? 2 : 1,
        reduced,
      }),
    );
  }
  if (cue.kind === "summon" || cue.kind === "set") {
    const zone = cueZone(cue.card),
      method =
        cue.kind === "summon"
          ? cue.method || "normal"
          : /position/.test(cue.text || "")
            ? "position"
            : "set";
    if (zone)
      trackMotion(
        owner,
        summonImpact(zone, {
          method,
          color:
            cue.kind === "set"
              ? "#cfe6ff"
              : attributeColor(engine.data?.[Number(cue.code)]?.attribute),
          ...motion,
        }),
      );
    // Level 5+ lands heavier (dust, then a shake from 7); the low byte holds the Level, Rank or Link rating.
    if (zone && cue.kind === "summon")
      juice.summonWeight(
        zone,
        Number(engine.data?.[Number(cue.code)]?.level) & 0xff,
      );
  }
  if (cue.kind === "move" || cue.kind === "draw") {
    // A card dropped on the field by hand-drag.js appears on its zone: no flight, wherever it was let go (user, 2026-11-23
    // and 2026-12-30).
    // Dec 12 hand audit: a card leaving a hand flew from the middle of the row and stayed in it until it landed, so it showed
    // twice. On a board drawn before this step it now flies from its own slot, which is hidden while it flies (patchHand
    // removes it when it lands).
    const landed = cue.kind === "move" ? handDrag.landing(cue) : null,
      handCard =
        cue.kind === "move" &&
        !landed &&
        handsDrawnFrom !== snapshot &&
        cue.from?.location === L.HAND
          ? handChild(cue.from, cue.code)
          : null,
      source = landed?.el || handCard || cueAnchor(cue.from),
      target = cueAnchor(cue.to),
      duration = share * (cue.kind === "draw" ? 35 : quick ? 100 : 260);
    let hold = 0;
    if (landed?.same) {
      showMovedCard(cue);
      landed.done();
    }
    // Only a destruction or Tribute gets a caption, where it was readable (CPU moves), fading instead of popping. A plain
    // move or draw has none: the flight shows it (user, Dec 12: no "Card moved to hand" / "Draw card").
    const shown = Math.max(
      pace,
      duration * (globalThis.presentationScale || 1),
    );
    if (shown >= 200 && (removal === "destroy" || removal === "tribute")) {
      caption = document.createElement("div");
      caption.className = "duel-cue";
      caption.textContent = removal === "destroy" ? "Destroyed" : "Tributed";
      field.append(caption);
      fadeOutWithin(caption, shown, 80);
    }
    if (removal && source) {
      const feedback = playRemovalFeedback(removal, source, motion);
      trackMotion(owner, feedback.animations);
      if (feedback.hide) {
        cueAnimations.push(feedback.hide);
        hold = removal === "destroy" ? 0.32 : 0.22;
      }
    }
    // Your own draws turn over in the air. Only a duel run on this device tells which cards they are (cue.codes).
    if (
      cue.kind === "draw" &&
      cue.to?.controller === 0 &&
      cue.codes?.[0] &&
      source &&
      target &&
      newEffectsOn()
    ) {
      drawn = drawFlip(source, target, {
        faces: cue.codes.filter(Boolean).map((code) => image(code)),
        back: backFor(0),
      });
      cueAnimations.push(...drawn.animations);
    } else if (source && target && !landed?.same) {
      // A card that lands face-down flies face-down; one landing in Defense Position flies sideways.
      const faceDown =
          [L.MZONE, L.SZONE].includes(cue.to?.location) &&
          !(cue.to.position & POS_FACEUP),
        sideways = cue.to?.location === L.MZONE && !!(cue.to.position & 12);
      const flight = cardFlight(source, target, {
        src:
          cue.code && !faceDown
            ? image(cue.code)
            : backFor(
                cue.to?.controller ?? cue.from?.controller,
                cue.to?.location,
                cue.to?.sequence,
              ),
        duration,
        hold,
        turn: sideways ? 90 : 0,
        endScale: sideways ? 0.85 : 1,
        reduced,
        simple: motion.compat,
      });
      moving = flight.el;
      cueAnimations.push(flight.animation);
      landed?.done();
      if (handCard) handCard.style.visibility = "hidden";
      if ([L.DECK, L.GRAVE, L.REMOVED, L.EXTRA].includes(cue.to?.location))
        flight.animation.finished.then(
          () => trackMotion(owner, landingPulse(target, { reduced })),
          () => {},
        );
    }
  }
  if (cue.kind === "attack") {
    const source = cueZone(cue.card),
      target =
        (cue.target?.location === L.MZONE ? cueZone(cue.target) : null) ||
        document.querySelector(
          cue.card.controller === 0 ? ".enemy-hand" : ".hand",
        );
    if (source && target) {
      attackNodes = [
        [source, "attack-source"],
        [target, "attack-target"],
      ];
      for (const [node, cls] of attackNodes) node.classList.add(cls);
      const a = pageRect(source),
        b = pageRect(target),
        x = a.x + a.width / 2,
        y = a.y + a.height / 2,
        dx = b.x + b.width / 2 - x,
        dy = b.y + b.height / 2 - y,
        strike = Math.min(650, pace);
      // The streak now spans the attack window instead of being cut at its brightest.
      beam = document.createElement("div");
      beam.className = "attack-beam";
      Object.assign(beam.style, {
        left: x + "px",
        top: y + "px",
        width: Math.hypot(dx, dy) + "px",
        transform: `rotate(${Math.atan2(dy, dx)}rad)`,
        animationDuration: strike + "ms",
      });
      document.body.append(beam);
      cueAnimations.push(
        source.animate(
          compatibilityEnabled()
            ? [
                { boxShadow: "0 0 0 transparent" },
                { boxShadow: "0 0 26px #ffd06b" },
                { boxShadow: "0 0 0 transparent" },
              ]
            : [
                { filter: "brightness(1)" },
                { filter: "brightness(2.5)" },
                { filter: "brightness(1)" },
              ],
          strike,
        ),
        target.animate(
          [
            { boxShadow: "0 0 0 transparent" },
            { boxShadow: "0 0 35px #ff593b" },
            { boxShadow: "0 0 0 transparent" },
          ],
          Math.min(750, pace),
        ),
      );
      trackMotion(
        owner,
        attackStrike(source, target, { duration: strike, ...motion }),
      );
      if (newEffectsOn()) {
        trackMotion(
          owner,
          attackSlash(target, field, {
            color: attributeColor(
              engine.data?.[Number(source.dataset.code)]?.attribute,
            ),
            direct: cue.target?.location !== L.MZONE,
            strikeMs: strike,
          }),
        );
      }
    }
  }
  // Let the compositor finish before removing flights or advancing to the next action.
  await Promise.all([
    duelDelay(pace),
    ...cueAnimations.map((animation) => animationSettled(animation)),
  ]);
  for (const animation of cueAnimations) animation.cancel();
  // Removes this cue's attack classes, beam, flying card and caption.
  const clear = () => {
    for (const [node, cls] of attackNodes) node.classList.remove(cls);
    beam?.remove();
    moving?.remove();
    drawn?.remove();
    caption?.remove();
  };
  if (engine !== owner || screen !== "duel") {
    clear();
    return false;
  }
  if (cue.kind === "move" && [L.MZONE, L.SZONE].includes(cue.from?.location)) {
    const source = cueZone(cue.from);
    source?.querySelector("img")?.remove();
    source?.classList.add("empty");
  }
  if (cue.kind === "move" && [L.MZONE, L.SZONE].includes(cue.to?.location))
    showMovedCard(cue);
  if (cue.kind === "move" || cue.kind === "draw" || cue.kind === "tag")
    patchHand(cue);
  clear();
  return true;
}
// Draws a moved card on its new field zone until the next render redraws the board.
// 50K survey, Dec 10: the hands only changed when the duel redrew after the last cue, so during a chain or the CPU's
// turn they jumped at the end. Each draw or move now takes the card out of or adds it to its hand row as it lands. The
// rows list the hand in sequence order, as the engine numbers it, and renderDuel() redraws them properly afterwards.
function patchHand(cue) {
  if (handsDrawnFrom === snapshot) return;
  // The hand row of the player at location p (controller 0 = you).
  const row = (place) =>
    document.querySelector(place.controller === 0 ? ".hand" : ".enemy-hand");
  // A Tag Duel swap (tag-duel.js) hands the team's row to the incoming duelist: its cards replace the row's.
  if (cue.kind === "tag") {
    const hand = Number.isInteger(cue.count) && row({ controller: cue.player });
    if (hand) {
      hand.replaceChildren();
      if (cue.count)
        patchHand({
          kind: "draw",
          to: { controller: cue.player, location: L.HAND },
          count: cue.count,
          codes: cue.codes,
        });
      else if (cue.player !== 0) syncEnemyHand(hand);
    }
    return;
  }
  if (cue.from?.location === L.HAND && Number.isInteger(cue.from.sequence)) {
    const removed = handChild(cue.from, cue.code);
    if (removed) {
      const parent = removed.parentElement;
      removed.remove();
      if (cue.from.controller !== 0) syncEnemyHand(parent);
    }
  }
  if (cue.to?.location !== L.HAND) return;
  const hand = row(cue.to);
  if (!hand) return;
  // Dec 12 hand audit: a draw cue stands for every card of its draw (duel.js count). One stand-in per draw showed Pot of
  // Greed's 2 cards as 1, and Card Destruction left both hands at 1 card until the redraw; your own draws showed a card
  // back (only the solo engine's own cues carry codes: non-enumerable, so Tag and hotseat copies lose them).
  const codes =
    cue.kind === "draw"
      ? Array.from(
          { length: Math.max(1, Number(cue.count) || 1) },
          (_, i) => Number(cue.codes?.[i]) || 0,
        )
      : [cue.code];
  for (const code of codes) {
    const img = document.createElement("img");
    img.alt = "";
    img.src =
      cue.to.controller === 0 && code
        ? image(code)
        : backFor(cue.to.controller);
    if (cue.to.controller !== 0) {
      img.className = "hand-temp";
      hand.append(img);
      continue;
    }
    // order: a hand the player rearranged (hand-drag.js, CSS order) still shows a new card at its end.
    const slot = document.createElement("button");
    slot.className = "hand-temp";
    slot.type = "button";
    slot.tabIndex = -1;
    slot.style.order = "999";
    slot.setAttribute("aria-hidden", "true");
    if (code) slot.setAttribute("data-code", code);
    slot.append(img);
    hand.append(slot);
  }
  if (cue.to.controller !== 0) syncEnemyHand(hand);
}
// The row's card for a cue leaving a hand: the one at its engine sequence, unless a hand shuffle (Robbin' Goblin, Great
// Phantom Thief) reordered the hand since the row was drawn; then the card with its code (Dec 12 hand audit, 7973ab68:
// Robbin' Goblin took Cannon Soldier and the row lost Guardian of the Throne Room until the redraw).
function handChild(from, code) {
  const cards = document.querySelector(
    from.controller === 0 ? ".hand" : ".enemy-hand",
  )?.children;
  if (!cards) return null;
  const element = cards[from.sequence] || null,
    wanted = Number(code) || 0;
  if (!wanted || Number(element?.dataset?.code) === wanted) return element;
  for (const el of cards) if (Number(el.dataset?.code) === wanted) return el;
  return element;
}
// Redraws the destination zone of a card that moved (new picture) without waiting for a full redraw.
function showMovedCard(cue) {
  const zone = cueZone(cue.to);
  if (zone) {
    const old = zone.querySelector("img");
    old?.remove();
    const img = document.createElement("img");
    img.src =
      cue.to.position & POS_FACEUP && cue.code
        ? image(cue.code)
        : backFor(cue.to.controller, cue.to.location, cue.to.sequence);
    zone.prepend(img);
    zone.classList.remove("empty");
    zone.classList.toggle(
      "defense",
      cue.to.location === L.MZONE && !!(cue.to.position & 12),
    );
  }
}

// Deck cards you are asked to pick from have been shown to you (the opponent's Painful Choice: you choose which of the
// 5 cards they add); drawn as card backs, the pick was blind (flag 70cb6e66).
function targetKnown(entry) {
  if (
    entry.controller === 1 &&
    entry.location === L.MZONE &&
    (engine.maskedMonsters?.isMasked(entry, L) ||
      snapshot?.players?.[1]?.monsters?.[entry.sequence]?.masked)
  )
    return false;
  return (
    entry.code &&
    (engine.handRevealed?.(0, entry) ||
      engine.knownFieldCard?.(0, entry) ||
      entry.controller === 0 ||
      entry.location === L.GRAVE ||
      entry.location === L.DECK ||
      (entry.location !== L.HAND &&
        entry.location !== L.DECK &&
        entry.location !== L.EXTRA &&
        !!(entry.position & POS_FACEUP)))
  );
}

let stagedChoice = null;

// Identity of the current prompt (the engine's pending message, or the Tag room's response number), to tell prompts apart.
function promptKey() {
  return tagUI ? snapshot?.tag?.responseNumber : engine?.pending;
}

// flag Dec 7 (3cb8d53e11): Magic Drain asked "Choose effect: 1: Yes / 2: No" with no card or question, and a tap only
// staged the answer for a small ✓ that sat over the opponent's field, so the player found no way to answer. A plain
// Yes/No option (system strings 1213/1214) answers on the first tap, and the prompt shows the card and its question.
const yesNoOption = (pending) =>
  pending?.type === M.SELECT_OPTION &&
  (pending.options || []).length > 0 &&
  pending.options.every((option) => [1213, 1214].includes(Number(option)));
// Ways to Normal/Tribute Summon a monster (Legion, Swift Gaia, Behemoth, Gilford ...). Mausoleum of the Emperor's
// "Normal Summon/Set a monster that requires 1 Tribute" options are its own effects and show their texts.
// Any option question between a Summon or Set from the menu and the Summon is the core's "which way" question
// (duel.js summonAsk), whatever its options are called (Discord 2026-12-16: "Normal Summon" / "Effect 2", an extra
// Normal Summon with no name, waited for a Confirm the player never found, and the duel looked stuck).
const summonWayChoice = (pending) =>
  pending?.type === M.SELECT_OPTION &&
  (pending.options || []).length > 1 &&
  (!!engine.summonAsk ||
    pending.options.every((option) =>
      /^(?:(Normal|Tribute) Summon\b(?!.*\ba monster\b)|Use your additional Normal Summon\b)/i.test(
        String(engine.description(option) || ""),
      ),
    ));
// Stages a prompt answer (highlighting the chosen card) so the player confirms it before it is sent.
function stageChoice(response, label, code = 0, source = null) {
  if (code)
    setPreview(
      code,
      source
        ? {
            dataset: {
              zone: [source.controller, source.location, source.sequence].join(
                ",",
              ),
            },
          }
        : null,
    );
  // The core lists a card once per summoning procedure; with 2+ the procedure question follows (procedureOptions).
  if (response?.type === R.SELECT_IDLECMD) summonProcedure = null;
  if (
    response?.type === R.SELECT_IDLECMD &&
    response.action === I.SELECT_SPECIAL_SUMMON
  ) {
    const list = engine?.pending?.special_summons || [],
      summon = list[response.index],
      count = summon
        ? list.filter(
            (x) =>
              x.code === summon.code &&
              x.location === summon.location &&
              x.sequence === summon.sequence,
          ).length
        : 0;
    if (count > 1)
      summonProcedure = {
        code: summon.code,
        asked: promptKey(),
        turn: engine.turn,
        prompt: null,
        info: null,
      };
  }

  const pending = engine.pending;

  const reviewChain =
    (pending?.type === M.SELECT_CHAIN &&
      Number.isInteger(response.index) &&
      response.index >= 0) ||
    (pending?.type === M.SELECT_EFFECTYN && response.yes === true);

  // Choosing how to Normal Summon (Legion the Fiend Jester's Tribute help: "Normal Summon" or "Normal Summon (...)") answers
  // on the first tap; only effect choices wait for Confirm (flag 29fe9645, 2026-11-26: neither option seemed to react).
  const summonWay = summonWayChoice(pending);
  const reviewEffect =
    !summonWay &&
    !yesNoOption(pending) &&
    pending?.type === M.SELECT_OPTION &&
    (pending.options?.length || engine.choices(pending).length) > 1;

  if (!reviewChain && !reviewEffect) return respond(response);

  // Double-click/tap confirms (PlaNow, Discord 2026-12-20; user: "good idea, will do", in-duel only): the same chain response
  // or effect option picked twice within DOUBLE_TAP_MS answers at once, as the check mark would. One tap still only picks it.
  const now = performance.now();
  if (
    stagedChoice &&
    stagedChoice.key === promptKey() &&
    now - (stagedChoice.at || 0) < DOUBLE_TAP_MS &&
    JSON.stringify(stagedChoice.response) === JSON.stringify(response)
  ) {
    stagedChoice = null;
    return respond(response);
  }
  stagedChoice = { response, label, key: promptKey(), at: now };
  reactionGroup = null;

  renderDuel();
}

// Takes the staged choice back: the same offer, with nothing picked.
function unstageChoice() {
  stagedChoice = null;
  reactionGroup = null;
  renderDuel();
}

// Chain/activation decisions live on the board instead of covering it.

let reactionGroup = null,
  reactionOffer = null,
  choiceBackAt = -Infinity;

// The "reaction" cards (chain, activate, summon on trigger) that the current prompt lets the player use.
function reactionChoices(pending = engine?.pending, allowHidden = false) {
  if (
    !pending ||
    pending.player !== 0 ||
    ![M.SELECT_CHAIN, M.SELECT_EFFECTYN].includes(pending.type) ||
    (pending.type === M.SELECT_CHAIN && !allowHidden && !offerChain(pending))
  )
    return [];

  return engine
    .choices(pending)
    .map((choice, index) => ({
      choice,
      index,
      source:
        pending.type === M.SELECT_CHAIN
          ? pending.selects?.[choice.response.index]
          : pending,
    }))
    .filter((x) =>
      pending.type === M.SELECT_CHAIN
        ? Number.isInteger(x.choice.response.index) &&
          x.choice.response.index >= 0
        : x.choice.response.yes === true,
    );
}

// True if the staged choice is this reaction entry for the current prompt.
function reactionSelected(x) {
  return (
    !!stagedChoice &&
    stagedChoice.key === promptKey() &&
    JSON.stringify(stagedChoice.response) === JSON.stringify(x.choice.response)
  );
}

// The on-screen element a reaction orb attaches to (hand card, field zone or pile).
function reactionAnchor(entry) {
  if (!entry) return null;

  if (entry.location === L.HAND && (entry.controller ?? entry.player) === 0) {
    const hand = document.querySelector(
      `.hand [data-hand="${entry.sequence}"]`,
    );

    return hand &&
      (!entry.code || Number(hand.dataset.code) === Number(entry.code))
      ? hand
      : null;
  }

  if ([L.MZONE, L.SZONE].includes(entry.location))
    return document.querySelector(
      `[data-zone="${entry.controller ?? entry.player},${entry.location},${entry.sequence}"]`,
    );

  // The Deck and Extra Deck glow too: Theinen's offer from the Deck only lit the small ✦ button, which a player could not
  // find (Discord, 2026-12-31).
  const pile = {
    [L.GRAVE]: "grave",
    [L.REMOVED]: "banished",
    [L.DECK]: "deck",
    [L.EXTRA]: "extra",
  }[entry.location];

  return pile
    ? document.querySelector(
        `[data-pile="${entry.controller ?? entry.player},${pile}"]`,
      )
    : null;
}

// Stages or sends the answer for the tapped reaction entries.
function chooseReaction(indices) {
  const entries = reactionChoices().filter((x) => indices.includes(x.index));
  if (!entries.length) return;

  if (entries.length === 1) {
    const x = entries[0];
    return stageChoice(
      x.choice.response,
      x.choice.label,
      x.choice.code || x.source?.code || 0,
      x.source,
    );
  }
  // Choosing again starts over, so leaving the chooser or the picker never leaves an earlier pick waiting for ✓.
  if (stagedChoice) unstageChoice();
  // Several effects of one card open the effect chooser, which explains each (2026-11-29); effects of different cards
  // (the ✦ orb) keep the picker.
  const anchorKey = (x) =>
    [
      x.choice.code || x.source?.code,
      x.source?.controller ?? x.source?.player,
      x.source?.location,
      x.source?.sequence,
    ].join(",");
  if (
    entries[0].source &&
    entries.every((x) => anchorKey(x) === anchorKey(entries[0]))
  ) {
    reactionGroup = null;
    openEffectChooser(
      entries.map((x) => x.choice),
      entries[0].choice.code || entries[0].source.code || 0,
      entries[0].source,
    );
    return;
  }

  reactionGroup = entries.map((x) => x.index);
  renderDuel();
}

const reactionLabels = new WeakMap();

// Adds the reaction highlight/orb styling to the cards that can react to the current prompt.
function decorateReactions() {
  document
    .querySelectorAll(
      ".reaction-available:not(.reaction-orb),.reaction-picked:not(.reaction-orb)",
    )
    .forEach((el) => {
      el.classList.remove("reaction-available", "reaction-picked");
      delete el.dataset.reactions;
      delete el.dataset.reactionForced;
      el.removeAttribute("aria-pressed");
      const label = reactionLabels.get(el);
      if (label != null) el.setAttribute("aria-label", label);
      else el.removeAttribute("aria-label");
      reactionLabels.delete(el);
    });

  placeReactionControls();
  if (document.querySelector(".effect-chooser")) lockReactionControls(true);

  const entries = reactionChoices();
  if (!entries.length) return;
  const mandatory = mandatoryChainResponse(engine.pending);

  const groups = new Map();
  for (const x of entries) {
    const el = reactionAnchor(x.source);
    if (el) {
      if (!groups.has(el)) groups.set(el, []);
      groups.get(el).push(x);
    }
  }

  for (const [el, list] of groups) {
    reactionLabels.set(el, el.getAttribute("aria-label"));
    el.classList.add("reaction-available");
    el.classList.toggle("reaction-picked", list.some(reactionSelected));
    if (
      mandatory &&
      list.some((x) => x.choice.response?.index === mandatory.index)
    )
      el.dataset.reactionForced = "";
    el.dataset.reactions = list.map((x) => x.index).join(",");
    el.setAttribute(
      "aria-label",
      list.length === 1
        ? list[0].choice.label
        : `Choose from ${list.length} available effects`,
    );
    el.setAttribute("aria-pressed", String(list.some(reactionSelected)));
  }

  // Choices without a visible card or pile anchor use an orb.

  const other = entries.filter((x) => !reactionAnchor(x.source)),
    orb = document.querySelector(".reaction-orb");

  if (orb) {
    orb.hidden = !other.length;
    orb.dataset.reactions = other.map((x) => x.index).join(",");
    orb.classList.toggle("reaction-picked", other.some(reactionSelected));
    orb.setAttribute("aria-pressed", String(other.some(reactionSelected)));
  }
}

// A forced window has no pass, so ✕ activates the effect that must activate (user, 2026-11-19); right-click and gamepad B press it too.
function reactionDecline(pending) {
  return (
    engine
      .choices(pending)
      .find((x) =>
        pending.type === M.SELECT_CHAIN
          ? x.response.index === null
          : x.response.yes === false,
      )?.response || forcedCancelResponse(pending)
  );
}

// The popup that says what the offer asks and what ✕ does (Settings > Gameplay > Explain Response Prompts): the panel of a
// relic's prompt (relicTag), at the top of the field when a hand card can answer.
function reactionPanel(pending, entries, chosen) {
  if (!state.settings.explainPrompts || !entries.length) return "";
  const codeOf = (entry) => entry?.choice.code || entry?.source?.code || 0,
    forced =
      pending.type === M.SELECT_CHAIN &&
      pending.forced &&
      forcedCancelResponse(pending),
    attack = engine.attackCard,
    attacker =
      attack &&
      snapshot.players?.[attack.controller]?.monsters?.[attack.sequence],
    prompt = reactionPrompt({
      picked: codeOf(chosen),
      forced: forced && pending.selects[forced.index]?.code,
      asking: pending.type === M.SELECT_EFFECTYN && codeOf(entries[0]),
      link: engine.activeChain?.at(-1)?.code,
      attacker: attacker?.code,
      phase: promptContext(engine, pending),
    }),
    name = prompt.code
      ? card(prompt.code)?.name || engine.name(prompt.code)
      : prompt.name,
    // "Activate · Attack Guidance Armor — Change the attack target": the effect's own name, when it has one.
    effect = chosen?.choice.label.split(" — ").slice(1).join(" — "),
    fromHand = entries.some((entry) => entry.source?.location === L.HAND);
  return `<div class="field-selection field-hint reaction-prompt${fromHand ? " hand-pick" : ""}"><div class="field-selection-panel" role="status"><span class="prompt-relic">${prompt.code ? `<img src="${image(prompt.code)}" alt="">` : ""}<small>${esc(prompt.ask)}</small><b>${esc(name)}</b></span>${effect ? `<strong>${esc(effect)}</strong>` : ""}<span class="selection-status" data-no-i18n>${noteMarkup(esc(tr(prompt.note)), lastPadKind())}</span></div></div>`;
}

// Buttons and text shown under a prompt for its reactions; resets the staging when the prompt changes.
function reactionMarkup(pending) {
  if (reactionOffer !== promptKey()) {
    reactionOffer = promptKey();
    reactionGroup = null;
  }

  const entries = reactionChoices(pending),
    chosen = entries.find(reactionSelected),
    chain = !!engine.chainDepth;

  const decline = reactionDecline(pending);

  const choices = reactionGroup
    ? entries.filter((x) => reactionGroup.includes(x.index))
    : [];

  const context = reactionContext(engine, pending);

  // While a card's effect or a card of the picker is being chosen, ✓ and ✕ wait; with one picked, ✕ goes back to choosing,
  // as the chooser's Cancel does (CaptDarkMatter, Discord 2026-12-29).
  const picking = choices.length > 0,
    no = chain ? "Do not chain" : "Do not activate",
    cancel = chosen
      ? btn(
          "✕",
          "choice-back",
          `aria-label="Back" title="Back" ${picking ? "disabled" : ""}`,
          "reaction-decline",
        )
      : btn(
          "✕",
          "reaction-decline",
          `aria-label="${no}" title="${no}" ${decline && !picking ? "" : "disabled"}`,
          "reaction-decline",
        );

  return `<div class="field-reaction" role="group" aria-label="${chain ? "Chain" : "Activate"} effect">${context ? `<div class="reaction-context">${esc(context)}</div>` : ""}<div class="reaction-buttons">${btn("✓", "choice-confirm", `aria-label="Confirm activation" title="Confirm" ${chosen && !picking ? "" : "disabled"}`, "reaction-confirm")}${cancel}</div></div>${picking ? "" : reactionPanel(pending, entries, chosen)}<button class="reaction-orb reaction-available" aria-label="Choose an effect from another location" title="Available effects from other locations" hidden>✦</button>${choices.length ? `<div class="reaction-picker" role="group" aria-label="Choose effect">${choices.map((x) => btn(`<img src="${image(x.choice.code || x.source?.code)}" alt=""><span>${esc(x.choice.label)}</span>`, "reaction-pick", `data-reaction-index="${x.index}"`, reactionSelected(x) ? "reaction-picked" : "")).join("")}${btn("Close", "reaction-close", "", "reaction-close")}</div>` : ""}`;
}

let promptHidden = false,
  sortOrder = [],
  sortPrompt = null,
  tributeDefaultPrompt = null,
  announcePrompt = null,
  announcePicks = new Set();

let hiddenPrompt = null;

// A card's own "select which…" hint (Riryoku: "Select the monster to halve its ATK") arrives as a separate hint
// message, not as the prompt's description; show it on card selections that have no description of their own.
function promptNotice(pending) {
  const own = engine.description(pending.description);
  if (own) return own;
  const hint = Number(engine.selectionHint);
  return ([
    M.SELECT_CARD,
    M.SELECT_UNSELECT_CARD,
    M.SELECT_TRIBUTE,
    M.SELECT_SUM,
  ].includes(pending.type) ||
    yesNoOption(pending)) &&
    Number.isFinite(hint) &&
    hint > 0
    ? engine.description(hint) || ""
    : "";
}
// A zone choice with nothing picked yet only lit the free zones, so players thought the game froze (flag 3857f3c1,
// 2026-11-14). The core's message names no card, so the line names the kind of zone instead.
function placePromptMarkup(pending) {
  const kinds = new Set(
      engine.choices(pending).map((a) => a.response.places?.[0]?.location),
    ),
    count = pending.count || 1;
  const text =
    count > 1
      ? `Choose ${count} zones.`
      : pending.type === M.SELECT_PLACE &&
          kinds.size === 1 &&
          kinds.has(L.MZONE)
        ? "Choose a Monster Zone."
        : pending.type === M.SELECT_PLACE &&
            kinds.size === 1 &&
            kinds.has(L.SZONE)
          ? "Choose a Spell & Trap Zone."
          : "Choose a zone.";
  return `<div class="field-selection field-hint"><div class="field-selection-panel" role="status">${relicTag(pending)}<strong>${esc(text)}</strong></div></div>`;
}
// The relic a prompt belongs to (duel.js trackPromptRelic): its icon and name sit on the prompt itself, so it never
// depends on the relic art cue that Reduce Motion, Performance or Compatibility can cut short (Discord, Deds, 2026-11-21).
function relicTag(pending) {
  const key = pending?.relic,
    name = key && content.artifacts?.[key]?.[0];
  if (!name) return "";
  const art = content.artifactInfo?.[key]?.art;
  return `<span class="prompt-relic" data-relic-prompt="${esc(key)}">${art ? `<img src="${relicImage(art)}" alt="" decoding="async">` : ""}<small>${isShadowRelic(key, content.artifactInfo) ? "Shadow relic effect" : "Relic effect"}</small><b>${esc(name)}</b></span>`;
}
// The heading of a window that lists cards to pick (pick-heading.js): what to pick, for which card, and how many so far.
function cardPickHeading(pending, subject) {
  const list = pending.type === M.SELECT_CARD,
    notice = promptNotice(pending);
  // A relic that asks has its own line above the heading (relicTag).
  const code = relicTag(pending)
    ? 0
    : subject ||
      (list
        ? Number(
            engine.resolvingChain || engine.forcedSource || engine.effect?.code,
          )
        : 0);
  const title = {
    [M.SELECT_CARD]: () =>
      pickTitle({
        hint: engine.description(pending.description)
          ? 0
          : Number(engine.selectionHint),
        text: notice,
        min: pending.min,
        max: pending.max,
      }),
    // Names the zones the materials come from and the total they need.
    [M.SELECT_SUM]: () =>
      sumMaterialsText(pending.selects, L, pending.amount, pending.select_max),
    [M.SELECT_TRIBUTE]: () => notice || "Choose tribute(s)",
    [M.SELECT_UNSELECT_CARD]: () => notice || "Choose materials",
  }[pending.type]();
  return pickHeadingMarkup({
    title: esc(title),
    source: code && {
      code,
      name: esc(card(code)?.name || engine.name(code)),
      image: image(code),
    },
    count: list && [pickSet.size, pending.max],
  });
}
// Builds the prompt panel for the engine message `m` (card selection, yes/no, options, announce, counters ...); '' when nothing is asked of the player or the board itself is the prompt.
function promptMarkup(pending) {
  if (promptHidden && hiddenPrompt !== pending) {
    promptHidden = false;
    hiddenPrompt = null;
  }
  if (promptHidden)
    return `<div class="return-prompt">${btn("Return to selection", "return-prompt")}</div>`;
  if (stagedChoice && stagedChoice.key !== promptKey()) stagedChoice = null;

  if (
    !pending ||
    pending.player !== 0 ||
    [M.SELECT_IDLECMD, M.SELECT_BATTLECMD].includes(pending.type)
  )
    return "";

  if (attackTargetSelection(pending)) return "";

  if ([M.SELECT_PLACE, M.SELECT_DISFIELD].includes(pending.type))
    return placeSet.length
      ? `<div class="field-selection"><div class="selection-actions">${btn("Clear", "clear-places")}${duelConfirm("Confirm placement", "confirm-places", placeSet.length === (pending.count || 1) ? "" : "disabled")}</div></div>`
      : placePromptMarkup(pending);

  if (pending.type === M.SELECT_CHAIN && !offerChain(pending)) return "";

  if ([M.SELECT_CHAIN, M.SELECT_EFFECTYN].includes(pending.type))
    return reactionMarkup(pending);

  const entries = selectionEntries(pending),
    onField = entries.filter((x) => fieldEntry(x.c));

  if (normalTributeSelection(pending)) return "";

  // On-field picks show the card's own hint when it has one, e.g. Riryoku's "Select the monster to halve its ATK".
  // Field and own-hand cards are picked where they are (user, 2026-11-15). A window opens only when some choices are
  // elsewhere (GY, Deck, banished, the opponent's hand), and then it lists every choice with a badge saying where it is.
  const onBoard = entries.filter((x) => boardEntry(x.c));
  if (onBoard.length) {
    const offBoard = entries.filter((x) => !boardEntry(x.c)),
      hint = promptNotice(pending),
      fromHand = onBoard.some((x) => handEntry(x.c)),
      label =
        hint ||
        (pending.type === M.SELECT_TRIBUTE
          ? "Choose tributes"
          : pending.type === M.SELECT_SUM ||
              pending.type === M.SELECT_UNSELECT_CARD
            ? "Choose materials"
            : "Choose a highlighted card");
    // A pick from the own hand puts its line at the top of the field, over the opponent's side, so it never covers the hand
    // (Mulligan's Offer, user 2026-12-21); with opponent's field cards among the choices it stays at the foot of the field.
    if (!offBoard.length) {
      const tag = relicTag(pending);
      // Ritual materials always show the running Level total, also when none is in the hand (Discord Dec 28, TimeLord).
      if (!fromHand && pending.type !== M.SELECT_SUM)
        return hint || tag
          ? `<div class="field-selection field-hint"><div class="field-selection-panel">${tag}${hint ? `<strong>${esc(hint)}</strong>` : ""}</div></div>`
          : "";
      const status = materialStatus(pending, pickSet, engine, M).text,
        top = onBoard.some((x) => fieldEntry(x.c) && x.c.controller !== 0)
          ? ""
          : " hand-pick";
      return `<div class="field-selection field-hint${top}"><div class="field-selection-panel" role="status">${tag}<strong>${esc(label)}${pickSet.size ? " · " + pickSet.size + " selected" : ""}</strong>${status ? `<small class="selection-status">${esc(status)}</small>` : ""}</div></div>`;
    }
    return `<div class="field-selection"><div class="field-selection-panel">${relicTag(pending)}<strong>${esc(label)}${pickSet.size ? " · " + pickSet.size + " selected" : ""}</strong><div class="off-field-options">${entries.map(({ c: entry, i }) => (targetKnown(entry) ? cardButton(entry.code, `data-target="${i}"`, pickSet.has(i)).replace(/<img[^>]*>/, (tag) => tag + placeBadge(entry)) : `<button class="cardbtn ${pickSet.has(i) ? "selected" : ""}" data-target="${i}"><img src="assets/card-back.jpg">${placeBadge(entry)}<span>Hidden card</span></button>`)).join("")}</div></div><div class="selection-actions">${selectionControls(pending)}</div></div>`;
  }

  if (
    [M.SELECT_YESNO, M.SELECT_EFFECTYN].includes(pending.type) &&
    Number(pending.description) === 31
  )
    return `<section class="prompt"><h3>Attack directly?</h3><p>Attack your opponent's LP directly</p>${duelConfirm("Confirm direct attack", "response", 'data-response="0"')}${duelCancel("No — choose monster", "response", 'data-response="1"')}</section>`;

  const names = {
    [M.SELECT_CHAIN]: engine.chainDepth
      ? "Chain a response?"
      : "Activate a card?",
    [M.SELECT_EFFECTYN]: "Activate effect?",
    [M.SELECT_YESNO]:
      Number(pending.description) === 0x7f34a1 ? "Reroll?" : "Confirm effect",
    [M.SELECT_POSITION]: "Choose position",
    [M.SELECT_OPTION]: "Choose effect",
    [M.ANNOUNCE_NUMBER]: "Declare a number",
  };

  const confirmation = [M.SELECT_YESNO, M.SELECT_EFFECTYN].includes(
    pending.type,
  );
  // Time Wizard's call shows the wheel's tower (heads) and skull (tails) on its two buttons.
  // Any Heads/Tails call is marked coin-call, so the controller lands on it (padControl snap).
  const coinCall =
      pending.type === M.SELECT_OPTION &&
      isCoinCall(pending.options.map((option) => engine.description(option))),
    wizardCall = coinCall && engine.name(engine.effect?.code) === "Time Wizard";

  let body = "",
    controls = "";

  if ([M.SELECT_CARD, M.SELECT_TRIBUTE, M.SELECT_SUM].includes(pending.type))
    body = `<div class="cardgrid">${pending.selects.map((c, i) => `<button class="cardbtn ${pickSet.has(i) ? "selected" : ""}" data-target="${i}" ${targetKnown(c) ? `data-preview="${c.code}"` : ""}><img src="${targetKnown(c) ? image(c.code) : "assets/card-back.jpg"}">${placeBadge(c)}<span>${targetKnown(c) ? esc(card(c.code)?.name || engine.name(c.code)) : "Face-down card"}${pending.type === M.SELECT_SUM ? `<br>Value ${c.amount & 65535}${c.amount >>> 16 ? " / " + (c.amount >>> 16) : ""}` : ""}</span></button>`).join("")}</div>`;
  else if (pending.type === M.SELECT_UNSELECT_CARD)
    body = `<div class="cardgrid">${selectionEntries(pending)
      .map(
        ({ c, i }) =>
          `<button class="cardbtn" data-target="${i}"><img src="${targetKnown(c) ? image(c.code) : "assets/card-back.jpg"}">${placeBadge(c)}<span>${i < pending.select_cards.length ? "Select" : "Remove"} · ${targetKnown(c) ? esc(engine.name(c.code)) : "Hidden card"}</span></button>`,
      )
      .join("")}</div>`;
  else if ([M.SORT_CARD, M.SORT_CHAIN].includes(pending.type)) {
    if (sortPrompt !== pending) {
      sortPrompt = pending;
      sortOrder = pending.cards.map((_, i) => i);
    }
    body = `<p>Top card first. Use the arrows to change the order, then press ✓.</p><div class="sort-cards">${sortOrder.map((i, pos) => `<div><button data-inspect="${pending.cards[i].code}"><img src="${image(pending.cards[i].code)}" alt="${esc(engine.name(pending.cards[i].code))}"></button><span>${pos + 1}. <bdi>${esc(engine.name(pending.cards[i].code))}</bdi></span>${btn("↑", "sort-up", `data-index="${pos}" ${pos ? "" : "disabled"} aria-label="Move up"`)}${btn("↓", "sort-down", `data-index="${pos}" ${pos < sortOrder.length - 1 ? "" : "disabled"} aria-label="Move down"`)}</div>`).join("")}</div>`;
    controls = duelConfirm("Confirm order", "sort-confirm");
  } else if (
    [M.ANNOUNCE_RACE, M.ANNOUNCE_ATTRIB, M.SELECT_COUNTER].includes(
      pending.type,
    )
  ) {
    body = `<p>${pending.type === M.SELECT_COUNTER ? "Select a legal response." : `Choose ${pending.count} ${pending.type === M.ANNOUNCE_RACE ? "Type" : "Attribute"}${pending.count > 1 ? "s" : ""}.`}</p>${advancedMarkup(pending)}${pending.type === M.SELECT_COUNTER || sandbox || tagUI ? "" : deckPeek(state.run)}`;
    controls =
      pending.type === M.SELECT_COUNTER
        ? duelConfirm("Confirm counters", "counters")
        : duelConfirm("Confirm announcement", "announce");
  }

  // Summoning procedures name their source and conditions (procedureOptions, 2026-11-29).
  else {
    const procs = procedureOptions(pending),
      opts = procs ? null : optionInfo(pending);
    body = `${pending.type === M.ANNOUNCE_CARD ? '<input id="announce-search" placeholder="Search card name">' : ""}${opts?.context ? `<p class="option-context">${esc(opts.context)}</p>` : ""}<div class="choices${coinCall ? " coin-call" : ""}${wizardCall ? " tw-calls" : ""}${procs ? " effect-chooser procedure-choices" : ""}${opts ? " effect-chooser option-choices" : ""}">${engine
      .choices(pending)
      .map((a, i) =>
        confirmation && typeof a.response.yes === "boolean"
          ? duelDecision(
              a.label,
              "response",
              `data-response="${i}"`,
              !a.response.yes,
            )
          : btn(
              wizardCall
                ? coinCallLabel(engine.description(pending.options[i]))
                : (a.code && !confirmation
                    ? `<img class="choice-art" src="${image(a.code)}" alt="" loading="lazy" decoding="async">`
                    : "") +
                    (procs?.[i]
                      ? procedureLabel(procs[i], procs)
                      : opts?.items[i]
                        ? optionLabel(opts.items[i], i)
                        : esc(
                            summonWayChoice(pending)
                              ? summonWayLabel(pending.options[i])
                              : a.label,
                          )),
              "response",
              `data-response="${i}" aria-pressed="${!!(stagedChoice && a.response.index === stagedChoice.response.index)}"`,
              (stagedChoice && a.response.index === stagedChoice.response.index
                ? "selected"
                : "") + (procs || opts ? " effect-choice" : ""),
            ),
      )
      .join(
        "",
      )}</div>${procs ? wayTexts(procs.map((x) => x.text)) : summonWayChoice(pending) ? wayTexts(pending.options.map(summonWayText)) : ""}`;
  }

  const listsCards = [
    M.SELECT_CARD,
    M.SELECT_TRIBUTE,
    M.SELECT_SUM,
    M.SELECT_UNSELECT_CARD,
  ].includes(pending.type);
  // The heading of a card list counts the picks; the others say more (Levels, tribute value) under the window.
  if (listsCards)
    controls = selectionControls(pending, pending.type === M.SELECT_CARD);

  if (
    pending.type === M.SELECT_CHAIN ||
    (pending.type === M.SELECT_OPTION &&
      pending.options.length > 1 &&
      !summonWayChoice(pending) &&
      !yesNoOption(pending))
  )
    controls = duelConfirm(
      "Confirm effect",
      "choice-confirm",
      stagedChoice ? "" : "disabled",
    );

  const material = [
    M.SELECT_SUM,
    M.SELECT_UNSELECT_CARD,
    M.SELECT_TRIBUTE,
  ].includes(pending.type);
  const subject =
    pending.code ||
    pending.card?.code ||
    (material ? engine.materialSubject : 0) ||
    (yesNoOption(pending) ? Number(engine.resolvingChain) || 0 : 0) ||
    (optionInfo(pending) ? optionMemo.code : 0) ||
    (pending.type === M.ANNOUNCE_NUMBER
      ? Number(
          engine.resolvingChain || engine.forcedSource || engine.effect?.code,
        ) || 0
      : 0);

  // Dec 25 (Mana, Discord): the window to pick a die result covered the opponent's monsters, whose Levels decide the pick.
  // A number prompt sits over the hand instead (.number-prompt), so the whole field stays visible.
  const place = pending.type === M.ANNOUNCE_NUMBER ? " number-prompt" : "";
  const heading = listsCards
    ? cardPickHeading(pending, subject)
    : `<h3>${wizardCall ? "Call heads or tails" : summonWayChoice(pending) ? `Choose how to ${engine.summonAsk?.set ? "Set" : "Summon"}` : names[pending.type] || "Resolve effect"}</h3>${[M.SELECT_CHAIN, M.SELECT_EFFECTYN].includes(pending.type) ? `<p class="prompt-context">${esc(promptContext(engine, pending))}</p>` : ""}${subject && !confirmation ? `<img class="prompt-card" data-preview="${subject}" src="${image(subject)}" alt="${esc(card(subject)?.name || "Card")}">` : ""}<p class="notice">${esc(promptNotice(pending))}</p>`;
  const panel = `<section class="prompt${place}">${btn("View field", "view-field", "", "view-field-button")}${relicTag(pending)}${heading}${body}</section>`;

  return controls
    ? `<div class="selection-dialog">${panel}<div class="selection-actions">${controls}</div></div>`
    : panel;
}

// Unstable DNA opens on last Duel's Type and Attribute (itch.io, user 2026-11-22): one tap confirms. Per device, best effort.
const DNA_PICKS = "ygo-unstable-dna",
  DNA_RELICS = ["unstable_dna", "genetic_override"];
// The last remembered race/attribute pick of that kind, or null.
function lastDnaPick(kind) {
  try {
    return JSON.parse(localStorage.getItem(DNA_PICKS) || "{}")[kind];
  } catch {
    return null;
  }
}
// Answers an ANNOUNCE_RACE / ANNOUNCE_ATTRIB prompt with the chosen bits (race and attribute values are bit flags, sent as BigInt).
function confirmAnnounce() {
  const pending = engine.pending;
  if (![M.ANNOUNCE_RACE, M.ANNOUNCE_ATTRIB].includes(pending?.type)) return;
  const values = [...announcePicks].map((bit) => 1n << BigInt(bit));
  if (values.length !== pending.count)
    return toast("Choose " + pending.count + " options.");
  if (DNA_RELICS.includes(pending.relic) && announcePicks.size === 1)
    rememberDnaPick(
      pending.type === M.ANNOUNCE_RACE ? "race" : "attribute",
      [...announcePicks][0],
    );
  return respond(
    pending.type === M.ANNOUNCE_RACE
      ? { type: R.ANNOUNCE_RACE, races: values }
      : { type: R.ANNOUNCE_ATTRIB, attributes: values.map(Number) },
  );
}
// Stores the chosen bit in localStorage under DNA_PICKS for next time.
function rememberDnaPick(kind, bit) {
  try {
    const all = JSON.parse(localStorage.getItem(DNA_PICKS) || "{}");
    all[kind] = bit;
    localStorage.setItem(DNA_PICKS, JSON.stringify(all));
  } catch {}
}
// Inputs for the rarer prompts: counter amounts (SELECT_COUNTER) and race/attribute pickers (ANNOUNCE_*).
function advancedMarkup(pending) {
  if (pending.type === M.SELECT_COUNTER)
    return `${pending.cards.map((entry, i) => `<label>${esc(engine.name(entry.code))}: <input data-counter="${i}" type="number" min="0" max="${entry.count}" value="0"></label>`).join("")}`;
  const kind = pending.type === M.ANNOUNCE_RACE ? "race" : "attribute";
  if (announcePrompt !== pending) {
    announcePrompt = pending;
    announcePicks = new Set();
    const last =
      DNA_RELICS.includes(pending.relic) && pending.count === 1
        ? lastDnaPick(kind)
        : null;
    if (
      Number.isInteger(last) &&
      (BigInt(pending.available) >> BigInt(last)) & 1n
    )
      announcePicks.add(last);
  }
  return iconChoiceGrid(
    iconChoices(kind, content.cards, pending.available, pending.count),
    kind,
    (x) =>
      `data-do="announce-pick" data-announce="${x.bit}" aria-pressed="${announcePicks.has(x.bit)}"`,
  );
}

let behaviourDraft = null,
  behaviourSending = false,
  behaviourSession = null;

// Opens the "Send a Flag" window with a draft (from the live duel, or a capture); the report is sent by
// sendBehaviourReport(). kind and text fill the window in at the start (the stuck-duel offer does).
async function openBehaviourReport(
  capture = null,
  { kind = "", text = "" } = {},
) {
  const session = capture ? null : tagUI?.session;

  const draft = {
    session,
    capture:
      capture ||
      (session
        ? null
        : captureBehaviour(engine?.replayRecord, {
            mode: sandbox ? "sandbox" : "solo",
            seat: 0,
            turn: snapshot?.turn,
            phase: snapshot?.phase,
          })),
  };

  behaviourDraft = draft;
  behaviourSession = session;

  dialog(
    "Send a Flag",
    flagWindowMarkup({
      status: session ? "Capturing replay…" : "",
      kind,
      text: esc(text),
      buttons:
        btn(
          "Send report",
          "send-behaviour",
          session ? "disabled" : "",
          "main-action",
        ) + btn("Send unsent flags", "send-unsent-flags"),
    }),
  );

  if (session) {
    try {
      const result = await session.request("flag-capture");
      draft.token = result.token;
      if (behaviourDraft === draft) {
        const b = document.querySelector('[data-do="send-behaviour"]');
        if (b) b.disabled = false;
        const status = document.querySelector("#behaviour-status");
        if (status) status.textContent = "Replay attached.";
      }
    } catch (e) {
      const status = document.querySelector("#behaviour-status");
      if (status) status.textContent = e.message;
    }
  }
}

// Uploads the drafted behaviour flag with its replay (replays.js) and closes the window; guarded against double sends.
async function sendBehaviourReport() {
  if (behaviourSending || !behaviourDraft) return;

  const draft = behaviourDraft,
    field = document.querySelector("#behaviour-description"),
    status = document.querySelector("#behaviour-status"),
    button = document.querySelector('[data-do="send-behaviour"]');

  const text = field?.value.trim();
  if (!text) {
    status.textContent = "Describe what happened first.";
    field.focus();
    return;
  }
  const description = flagDescription(chosenFlagKind(), text);

  behaviourSending = true;
  button.disabled = true;
  status.textContent = "Uploading report…";

  try {
    const result = draft.session
      ? await draft.session.request("flag-submit", {
          token: draft.token,
          description,
        })
      : await uploadBehaviour(draft.capture, description);
    if (behaviourDraft === draft) {
      status.textContent = result.pending
        ? `Flag saved ${draft.session ? "on the host device" : "offline"}. ${result.pending} unsent flag(s). Use Send unsent flags to retry. ${result.error || ""}`
        : "Report sent. Thank you!";
      button.textContent = result.pending ? "Saved" : "Sent";
      field.disabled = true;
      behaviourDraft = null;
    }
  } catch (e) {
    status.textContent = e.message;
    button.disabled = false;
  } finally {
    behaviourSending = false;
  }
}

// Adds a Fusion Summon cue when the engine sent none: the Extra Deck shrank and a new Fusion monster appeared on the field between two snapshots.
function ensureFusionCue(owner, before, after) {
  if (owner?.turned) return; // the board turned around (hotseat-duel.js): the two snapshots are of different sides
  const oldPlayer = before?.players?.[0],
    newPlayer = after?.players?.[0];
  if (
    !oldPlayer ||
    !newPlayer ||
    Number(newPlayer.extra) >= Number(oldPlayer.extra)
  )
    return;
  const oldMonsters = new Set(
    oldPlayer.monsters
      .filter(Boolean)
      .map((monster) => `${monster.sequence}:${monster.code}`),
  );
  const summoned = newPlayer.monsters.find(
    (monster) =>
      monster &&
      !oldMonsters.has(`${monster.sequence}:${monster.code}`) &&
      Number(owner.data?.[monster.code]?.type) & TYPE_FUSION,
  );
  if (!summoned) return;
  const existing = owner.visuals.find(
    (visual) =>
      visual.kind === "fusion-summon" &&
      Number(visual.code) === Number(summoned.code),
  );
  const isMonster = (code) =>
    !!(Number(owner.data?.[Number(code)]?.type) & TYPE_MONSTER);
  let materialCards = (existing?.materialCards || []).filter((material) =>
    isMonster(material.code),
  );
  if (materialCards.length < 2) {
    // Monsters moved with REASON_MATERIAL (0x8) from hand, field, GY or banishment this step are the likely materials.
    const moves = owner.visuals.filter(
      (material) =>
        material.kind === "move" &&
        Number(material.reason) & 0x8 &&
        Number(material.code) > 0 &&
        isMonster(material.code) &&
        [L.HAND, L.MZONE, L.GRAVE, L.REMOVED].includes(
          material.from?.location,
        ) &&
        [L.GRAVE, L.REMOVED, L.EXTRA, L.DECK].includes(material.to?.location),
    );
    const moved = moves.map((material) => ({
      code: Number(material.code),
      controller: material.from.controller,
      location: material.from.location,
      sequence: material.from.sequence,
    }));
    const seen = new Set(
      materialCards.map(
        (material) =>
          `${material.controller}:${material.location}:${material.sequence}:${material.code}`,
      ),
    );
    for (const material of moved) {
      const key = `${material.controller}:${material.location}:${material.sequence}:${material.code}`;
      if (!seen.has(key)) {
        materialCards.push(material);
        seen.add(key);
      }
    }
  }
  if (materialCards.length < 2) {
    const oldCounts = new Map();
    for (const entry of oldPlayer.grave || [])
      if (entry?.code && isMonster(entry.code))
        oldCounts.set(
          Number(entry.code),
          (oldCounts.get(Number(entry.code)) || 0) + 1,
        );
    for (const entry of newPlayer.grave || [])
      if (entry?.code && isMonster(entry.code)) {
        const code = Number(entry.code),
          count = oldCounts.get(code) || 0;
        if (count) oldCounts.set(code, count - 1);
        else
          materialCards.push({
            code,
            controller: 0,
            location: L.GRAVE,
            sequence: entry.sequence,
          });
      }
    for (const entry of newPlayer.banished || [])
      if (
        entry?.code &&
        isMonster(entry.code) &&
        !(oldPlayer.banished || []).some((x) => x?.code === entry.code)
      )
        materialCards.push({
          code: Number(entry.code),
          controller: 0,
          location: L.REMOVED,
          sequence: entry.sequence,
        });
  }
  if (materialCards.length < 2) {
    const afterHeld = new Set(
      [...newPlayer.hand, ...newPlayer.monsters]
        .filter(Boolean)
        .map((entry) => `${entry.location}:${entry.sequence}:${entry.code}`),
    );
    for (const entry of oldPlayer.hand
      .filter(Boolean)
      .concat(oldPlayer.monsters.filter(Boolean)))
      if (
        isMonster(entry.code) &&
        !afterHeld.has(`${entry.location}:${entry.sequence}:${entry.code}`)
      )
        materialCards.push({
          code: Number(entry.code),
          controller: 0,
          location: entry.location,
          sequence: entry.sequence,
        });
  }
  const unique = new Set();
  materialCards = materialCards
    .filter((entry) => {
      const key = `${entry.controller}:${entry.location}:${entry.sequence}:${entry.code}`;
      if (!isMonster(entry.code) || unique.has(key)) return false;
      unique.add(key);
      return true;
    })
    .slice(0, 5);
  const materials = materialCards.map((material) => Number(material.code));
  if (existing) {
    existing.materials = materials;
    existing.materialCards = materialCards;
  } else
    owner.visuals.push({
      kind: "fusion-summon",
      code: Number(summoned.code),
      materials,
      materialCards,
      card: { controller: 0, location: L.MZONE, sequence: summoned.sequence },
    });
}

// Online answers apply at once, but an animation may still be running: the prompt must not wait on screen for it.
function clearAnsweredPrompt() {
  removeActions();
  for (const prompt of document.querySelectorAll(
    ".duel-main .selection-dialog,.duel-main .field-selection,.duel-main .return-prompt,.duel-main .reaction-prompt,.duel-main .field-reaction,.duel-main .reaction-picker,.duel-main .reaction-orb,.duel-main>.prompt",
  ))
    prompt.remove();
}

// Yu-Jo Friendship (the user, 2026-12-13): refusing the CPU's handshake gets its eggplant emote. The CPU's Yu-Jo asks
// the player to pick between its two strings, shake hands (id*16) or refuse (id*16+1); only the refusal counts.
const YUJO_REFUSE = 81332143 * 16 + 1;
const refusedYujo = (m, r) =>
  m?.type === M.SELECT_OPTION &&
  m.player === 0 &&
  Number(m.options?.[r?.index]) === YUJO_REFUSE;

// The prompt whose refused answer was already followed by a second try (see the end of respond).
let askedAgain = null;

// Sends the player's answer to the engine's pending prompt (after clearing chain/staging state), then plays the resulting cues and redraws; the one gate every answer passes.
async function respond(response) {
  if (inspectionPaused()) return;
  if (partnerHolds() && !partnerAnswer) return;
  const autobattled = partnerAnswer && autobattling();
  // The question of how to Summon comes right after the Summon was picked; any other answer means it was not asked.
  if (summonProcedure && summonProcedure.asked !== promptKey())
    summonProcedure = null;
  clearTimeout(manualChainTimer);
  manualChainTimer = 0;
  manualChainPrompt = null;
  heldChainPrompt = null;
  stagedChoice = null;
  promptHidden = false;
  tributeDefaultPrompt = null;
  if (tagUI && screen === "duel") {
    if (!tagUI.session?.duelReady) return toast("Reconnecting…");
    pickSet.clear();
    placeSet = [];
    clearAnsweredPrompt();
    try {
      const result = await tagUI.session.request("duel-response", {
        number: snapshot.tag.responseNumber,
        response,
      });
      if (result?.stale && screen === "duel") renderDuel();
    } catch (error) {
      toast(error.message);
      if (screen === "duel") renderDuel();
    }
    return;
  }
  if (busy || screen !== "duel") return;
  if (lesson && !lesson.script.check(engine, response)) {
    lesson.coach.nudge();
    // A card dragged onto a zone for a refused move goes back to the hand.
    resetHandDrag();
    renderDuel();
    return;
  }
  busy = true;
  if (autobattled) markAutobattled();
  chainOverride = false;
  removeActions();
  pickSet.clear();
  placeSet = [];
  clearAnsweredPrompt();
  const playerAction = engine.pending?.player === 0 && snapshot.player === 0;
  let toResult = false,
    unanswered = false;
  try {
    const beforeSnapshot = snapshot,
      before = { turn: snapshot.turn, phase: snapshot.phase };
    const yujoRefused = refusedYujo(engine.pending, response);
    snapshot = engine.respond(response);
    freeTurnLimit();
    if (yujoRefused) showDuelEmote("🍆", false);
    const taught = lesson?.script.done();
    ensureFusionCue(engine, beforeSnapshot, snapshot);
    if (lesson) {
      lesson.coach.setStep(null);
      if (taught?.after) lesson.coach.say(taught.after);
      await playDuelCues(playerAction, true);
      if (!lesson || screen !== "duel") return;
      if (snapshot.finished) {
        await finishLesson(snapshot.finished.player);
        return;
      }
      renderDuel();
      scheduleAI();
      return;
    }
    if (sandbox) {
      if (snapshot.finished) {
        if (!isCardWin(snapshot.finished))
          await playDuelCues(playerAction, true);
        await finishSandbox(snapshot.finished.player);
        return;
      }
      await playDuelCues(playerAction, true);
      await waitForInspection();
      if (duelEnding || screen !== "duel" || !sandbox) return;
      renderDuel();
      scheduleAI();
      return;
    }
    await command("response", {
      response: encode(response),
      checkpoint: phaseCheckpoint(before, snapshot),
      ...(autobattled ? { autobattled } : {}),
    }).catch((error) => {
      if (!snapshot?.finished) throw error;
      console.error("The last answer could not be recorded:", error);
    });
    if (snapshot.finished) {
      if (!isCardWin(snapshot.finished))
        await endStep(() => playDuelCues(playerAction, true));
      toResult = true;
      await completeDuel(snapshot.finished.player);
      return;
    }
    await playDuelCues(playerAction, true);
    await waitForInspection();
    if (duelEnding || screen !== "duel") return;
    renderDuel();
    scheduleAI();
  } catch (e) {
    // A duel the core has finished goes on to its result even when something after its last answer threw before the
    // result was reached (a mod's cue, picture or rule in the answer's presentation): the error toast left the finished
    // duel on screen with no prompt until Surrender ("Rogue Duelist Expanded", Discord Dec 13, after 58aaa2ba).
    if (
      engine?.finished &&
      !toResult &&
      !duelEnding &&
      !lesson &&
      !sandbox &&
      screen === "duel"
    ) {
      console.error("After the last answer:", e);
      try {
        snapshot = engine.snapshot();
      } catch {
        snapshot = { ...snapshot, finished: engine.finished };
      }
      if (!snapshot?.finished)
        snapshot = { ...snapshot, finished: engine.finished };
      try {
        await completeDuel(snapshot.finished.player);
      } catch (error) {
        toast("Selection could not resolve: " + engineErrorText(error, engine));
        renderDuel();
      }
      return;
    }
    toast("Selection could not resolve: " + engineErrorText(e, engine));
    renderDuel();
    unanswered = true;
  } finally {
    busy = false;
  }
  // An answer the core refused, or one whose animations failed, leaves a prompt open. Without this nobody was asked again:
  // the CPU never went on and an automatic pass was never sent (flag Jan 1, "CPU not ending turn"). Once per prompt, so a
  // CPU answer that is refused twice does not repeat without end.
  if (unanswered && askedAgain !== engine?.pending) {
    askedAgain = engine?.pending;
    scheduleAI();
  }
}

// Every new duel starts on Chain sometimes (Discord 2026-12-05, Rob: a No chain from the last duel lost the next one to a
// missed trigger; the user: "I'll make this the default actually rather than adding a setting"). Resumed duels keep theirs.
const resetChainMode = () => {
  chainMode = "sometimes";
  rightClickNoChain = false;
};
let chainMode = "sometimes",
  chainOverride = false,
  rightClickNoChain = false,
  rightClickPointer = null,
  rightClickHoldTimer = 0,
  rightClickDownAt = -1e9,
  heldAlwaysChain = false,
  heldChainPointer = null,
  heldChainTimer = 0,
  heldChainPrompt = null,
  manualChainTimer = 0,
  manualChainPrompt = null;

// A forced window can't be passed, so holding right-click (no chain) still shows it rather than answering it with a pass.
function offerChain(pending) {
  const holdOverride = heldAlwaysChain || pending === heldChainPrompt;
  return (
    !!pending?.forced ||
    ((holdOverride || !rightClickNoChain) &&
      chainWindowAllowed(
        pending,
        holdOverride ? "always" : chainMode,
        engine?.activeChain,
        {
          legacy: !!state.settings.legacyChainSometimes,
          turnPlayer: engine?.player,
          phase: engine?.phase,
          attackers:
            pending &&
            engine
              ?.query?.(1 - pending.player, L.MZONE)
              ?.filter((monster) => monster && monster.position & 1).length,
          enemyLp: pending && engine?.lp?.[1 - pending.player],
          card: (code) => card(code),
          script: (code) => engine?.scripts?.[`c${code}.lua`],
        },
      ))
  );
}

// Label of the chain toggle button: "Always chain (held)", "No chain" (right-click held or chain mode never), "Chain sometimes" or "Chain".
function chainLabel() {
  return heldAlwaysChain
    ? "Always chain (held)"
    : rightClickNoChain
      ? "No chain"
      : chainMode === "sometimes"
        ? "Chain sometimes"
        : chainMode === "never"
          ? "No chain"
          : "Chain";
}

// Redraws the chain toggle button (and its floating copy) after the chain mode changes.
function refreshChainToggle() {
  const original = document.getElementById("chain-toggle");
  if (!original) return;
  const temporary = heldAlwaysChain;
  original.classList.toggle(
    "chain-disabled",
    !temporary && (rightClickNoChain || chainMode === "never"),
  );
  original.classList.toggle(
    "chain-sometimes",
    !temporary && !rightClickNoChain && chainMode === "sometimes",
  );
  original.setAttribute(
    "aria-pressed",
    temporary
      ? "true"
      : rightClickNoChain
        ? "false"
        : chainMode === "sometimes"
          ? "mixed"
          : String(chainMode === "always"),
  );
  original.title = chainLabel();
  const label = original.querySelector("span");
  if (label) label.textContent = chainLabel();
  syncModalChain();
}

// Right mouse button held down = temporarily do not chain.
function setRightClickNoChain(active) {
  if (rightClickNoChain === active) return;
  rightClickNoChain = active;
  refreshChainToggle();
  if (screen === "duel" && !busy) {
    renderDuel();
    scheduleAI();
  }
}

// Holding the chain button = temporarily chain everything.
function setHeldAlwaysChain(active) {
  if (heldAlwaysChain === active) return;
  heldAlwaysChain = active;
  refreshChainToggle();
  if (screen === "duel" && !busy) scheduleAI();
}

// Ends the held "always chain" mode when the held pointer is released (other pointers are ignored).
function releaseHeldAlwaysChain(e) {
  if (
    e?.pointerId != null &&
    heldChainPointer != null &&
    e.pointerId !== heldChainPointer
  )
    return;
  clearTimeout(heldChainTimer);
  heldChainTimer = 0;
  heldChainPointer = null;
  if (!heldAlwaysChain) return;
  const pending = engine?.pending;
  heldChainPrompt =
    pending?.player === 0 && pending.type === M.SELECT_CHAIN ? pending : null;
  heldAlwaysChain = false;
  refreshChainToggle();
  if (screen === "duel" && !busy && !heldChainPrompt) {
    renderDuel();
    scheduleAI();
  }
}

// A run duel's CPU gives up after 3 of its turns under a Yata-Garasu lock (yata-lock.js; Discord Dec 15).
function cpuGivesUp() {
  if (
    screen !== "duel" ||
    !engine ||
    sandbox ||
    tagUI ||
    lesson ||
    engine.pending?.player !== 1 ||
    !yataSurrender(engine, 1)
  )
    return false;
  toast(
    tr("{0} surrenders.").replace(
      "{0}",
      content.characters[state.run?.duel?.opponent ?? state.run?.opponent]
        ?.name || "The CPU",
    ),
  );
  completeDuel(0).catch((error) => toast(error.message));
  return true;
}
// Decides what happens next in a solo duel: waits for the CPU's turn (with the CPU delay setting), or opens the manual response window for the player, or calls the tutorial/partner schedulers. Called after every engine message.
function scheduleAI() {
  clearTimeout(aiTimer);
  if (duelEnding) return;
  if (lesson) return scheduleLesson();
  if (inspectionPaused()) return;
  if (partnerHolds()) return schedulePartner();
  if (cpuGivesUp()) return;
  const pending = engine?.pending;
  const manualWindow =
    pending?.type === M.SELECT_CHAIN &&
    pending.player === 0 &&
    engine.player !== 0 &&
    !pending.forced &&
    relicTriggerIndex(pending) < 0 &&
    !offerChain(pending) &&
    pending.selects?.some(
      (entry) =>
        (entry.controller ?? entry.player) === 0 &&
        [L.HAND, L.MZONE, L.SZONE, L.GRAVE, L.REMOVED].includes(entry.location),
    );
  if (manualWindow) {
    if (manualChainPrompt !== pending) {
      clearTimeout(manualChainTimer);
      manualChainPrompt = pending;
      manualChainTimer = setTimeout(
        () => {
          if (engine?.pending === pending && !heldChainPrompt) {
            manualChainPrompt = null;
            manualChainTimer = 0;
            respond({ type: R.SELECT_CHAIN, index: null });
          }
        },
        Math.max(
          0,
          Math.min(
            2000,
            Number(state?.settings?.manualResponseWindow ?? 200) || 0,
          ),
        ),
      );
    }
    return;
  }
  clearTimeout(manualChainTimer);
  manualChainTimer = 0;
  manualChainPrompt = null;
  const automatic = automaticChainResponse(
    engine?.pending,
    !offerChain(engine?.pending),
    M,
    R,
  );
  if (screen === "duel" && automatic && (!tagUI || tagUI.session.duelReady)) {
    const owner = engine,
      pending = engine.pending;
    aiTimer = setTimeout(() => {
      if (engine === owner && engine.pending === pending && screen === "duel") {
        const current = automaticChainResponse(
          pending,
          !offerChain(pending),
          M,
          R,
        );
        if (current) respond(current);
      }
    }, 50);
    return;
  }
  const placed =
    screen === "duel" &&
    (handDrag.placeFor(engine?.pending) ||
      dragTribute(engine?.pending) ||
      autoPlacement(engine?.pending) ||
      autoSingle(engine?.pending));
  if (placed && (!tagUI || tagUI.session.duelReady)) {
    const owner = engine,
      pending = engine.pending;
    aiTimer = setTimeout(() => {
      if (engine === owner && engine.pending === pending && screen === "duel")
        respond(placed);
    }, 50);
    return;
  }
  if (tagUI) {
    if (
      screen === "duel" &&
      engine?.pending?.type === M.SELECT_CHAIN &&
      !offerChain(engine.pending) &&
      tagUI.session.duelReady
    )
      aiTimer = setTimeout(() => {
        if (
          engine?.pending?.type === M.SELECT_CHAIN &&
          !offerChain(engine.pending)
        )
          respond({ type: R.SELECT_CHAIN, index: null });
      }, 50);
    return;
  }
  if (screen !== "duel" || !engine?.pending) return;
  if (
    engine.pending.player === 0 &&
    engine.pending.type === M.SELECT_CHAIN &&
    !offerChain(engine.pending)
  ) {
    aiTimer = setTimeout(() => {
      if (
        engine?.pending?.type === M.SELECT_CHAIN &&
        !offerChain(engine.pending)
      )
        respond({ type: R.SELECT_CHAIN, index: null });
    }, 50);
    return;
  }
  if (engine.pending.player === 1) {
    const pending = engine.pending;
    markCpuDue(pending);
    aiTimer = setTimeout(() => {
      try {
        // Mods' CPUs stay out of the tutorial, and of Destiny Duels, which pay out by their result (Shadow Betting).
        const started = performance.now(),
          response =
            lesson || sandbox?.setup?.destiny
              ? engine.auto()
              : cpuAnswer(engine, cpuDuelFacts()),
          took = performance.now() - started;
        if (took > SLOW_MS) cpuDecisionSlow(pending, response, took);
        const pass = pending.type === M.SELECT_CHAIN && response.index == null;
        if (pass) respond(response);
        else
          aiTimer = setTimeout(
            () => {
              if (engine.pending === pending && screen === "duel")
                respond(response);
            },
            (engine.inDamageStep ? 50 : 120) + cpuDelay(),
          );
      } catch (e) {
        toast("Opponent paused: " + e.message);
      }
    }, 0);
  }
}
// Free Duels Tag Duel (free-tag-duel.js): while your CPU partner is your team's active duelist, the CPU answers your
// side's prompts at the opponents' pace, and respond() takes no answer from you (partnerAnswer marks the partner's own).
let partnerAnswer = false;
// Millennium Puzzlebox (puzzlebox.js): in the campaign the CPU answers the player's own prompts the same way, in both
// players' turns.
const CPU_REVEAL_MS = 1600; // how long cards revealed in a Duel the CPU plays for you stay on screen
const puzzleboxContext = () => ({ sandbox, tag: tagUI, lesson });
const puzzleboxDuel = () =>
  screen === "duel" && cpuPlaysForYou(state.run, puzzleboxContext());
// Autobattle (autobattle.js): the CPU answers the player's prompts the same way while Autoplay is on, until the player
// presses Auto. Each new Duel starts with the CPU playing again.
let autobattlePaused = false,
  duelAutobattled = false; // the CPU answered at least one prompt of this Duel
const autobattleOffered = () =>
  screen === "duel" && autobattleAllowed(state.run, puzzleboxContext());
const autobattleShown = () =>
  !!state.settings.autobattle && autobattleOffered();
// The Autoplay button of a duel's Options window, where the CPU may play.
const autoplayOption = () =>
  autobattleOffered() ? autoplayButton(!!state.settings.autobattle) : "";
const autobattling = () => autobattleShown() && !autobattlePaused;
const cpuPlaysDuel = () => puzzleboxDuel() || autobattling();
// Marks this Duel as played by Autobattle; its replay too, so a study of the players' own moves can leave it out.
function markAutobattled() {
  duelAutobattled = true;
  if (engine.replayRecord) engine.replayRecord.autobattled = true;
}
// The CPU or the player takes the seat over. While an answer plays out only the button changes: the Duel redraws after it.
function refreshAutobattle() {
  if (screen !== "duel" || !engine || duelEnding) return;
  if (busy) {
    const button = app.querySelector(".autobattle-button");
    if (autobattleShown()) updateAutobattleButton(button, !autobattlePaused);
    else button?.remove();
    return;
  }
  clearTimeout(aiTimer);
  removeActions();
  pickSet.clear();
  placeSet = [];
  stagedChoice = null;
  heldChainPrompt = null;
  clearAnsweredPrompt();
  renderDuel();
  scheduleAI();
}
// Whether the CPU, not the player, answers the player's side's prompt now.
const partnerHolds = () =>
  (sandbox?.tag && engine?.partnerActs) ||
  (screen === "duel" &&
    cpuAnswers(state.run, engine?.pending, puzzleboxContext())) ||
  (engine?.pending?.player === 0 && autobattling());
// In a free Tag duel, answers the partner's prompts on a timer; respond() takes no answer from the player meanwhile (partnerAnswer marks the partner's own).
function schedulePartner() {
  if (screen !== "duel" || !engine?.pending) return;
  const owner = engine,
    pending = engine.pending,
    answer = (response) => {
      if (
        engine !== owner ||
        engine.pending !== pending ||
        screen !== "duel" ||
        !partnerHolds()
      )
        return;
      partnerAnswer = true;
      try {
        respond(response);
      } finally {
        partnerAnswer = false;
      }
    };
  aiTimer = setTimeout(() => {
    if (engine !== owner || engine.pending !== pending) return;
    try {
      const response = engine.auto();
      if (pending.type === M.SELECT_CHAIN && response.index == null)
        answer(response);
      else
        aiTimer = setTimeout(
          () => answer(response),
          (engine.inDamageStep ? 50 : 120) + cpuDelay(),
        );
    } catch (e) {
      // Autobattle that cannot decide hands the prompt to the player instead of stopping the Duel.
      if (autobattling()) {
        console.error("Autobattle:", e);
        autobattlePaused = true;
        refreshAutobattle();
      } else toast("Partner paused: " + e.message);
    }
  }, 0);
}
// The screen follows the team's active duelists (portraits, names, music), and while the partner holds the prompt it
// is drawn as an online Tag partner sees it: no choices to make.
function syncFreeTag() {
  const ids = sandbox?.tag?.ids;
  if (!ids || !engine?.activeSeats || !state.run?.sandbox) return;
  const [own, opponent] = freeTagActive(ids, engine.activeSeats),
    seat = (id) => (content.characters[id] ? id : 0);
  state.run.character = seat(own);
  state.run.opponent = seat(opponent);
  state.run.encore_active = opponent < 0;
}

// Stall watch (2026-11-03): in a solo duel, once the CPU has been handed a prompt (scheduleAI), it answers within a
// fraction of a second. If it still hasn't after 10 seconds of unpaused play, offer a behaviour flag with the replay,
// once per duel. Time only counts while the CPU is due: never while the player has the prompt, the duel is paused, a
// dialog or inspection is open, the app is hidden, or animations are still playing before the CPU's turn.
const STALL_AFTER = 10000,
  stallOffered = new WeakMap();
let cpuDue = null,
  stallTick = Date.now();
// Starts the stall watch clock for the current CPU prompt (see the comment below).
function markCpuDue(pending) {
  if (cpuDue?.engine !== engine || cpuDue.pending !== pending)
    cpuDue = { engine, pending, since: Date.now() };
}
// A backgrounded app or throttled tab stops this timer without firing it while hidden, so the first tick after coming
// back saw minutes "without a move" (flag 297a54b0, 2026-11-18). A gap between ticks restarts the count.
document.addEventListener("visibilitychange", () => {
  if (cpuDue) cpuDue.since = Date.now();
});
setInterval(() => {
  const due = cpuDue,
    now = Date.now(),
    gap = now - stallTick;
  stallTick = now;
  if (
    !due ||
    screen !== "duel" ||
    lesson ||
    sandbox ||
    tagUI ||
    cpuViewer ||
    engine !== due.engine ||
    engine.finished ||
    duelEnding ||
    engine.pending !== due.pending ||
    engine.pending?.player !== 1
  ) {
    cpuDue = null;
    return;
  }
  if (document.hidden || modal.open || inspectionPaused() || gap > 2500) {
    due.since = now;
    return;
  }
  if (
    now - due.since < STALL_AFTER ||
    stallOffered.get(engine) === engine.presentationDuel
  )
    return;
  stallOffered.set(engine, engine.presentationDuel);
  stallNote = `Detected automatically: the CPU made no move for 10 seconds (turn ${snapshot?.turn ?? "?"}, prompt ${engine.pending?.type ?? "none"}).`;
  dialog(
    "The duel seems stuck",
    `<p>The CPU hasn't moved for 10 seconds. You can flag it with the replay attached, so it can be fixed, or keep waiting.</p>${btn("Send a Flag", "stall-flag", "", "primary")}${btn("Keep waiting", "close")}`,
  );
}, 1000);
let stallNote = "";
// Slow CPU decision report (2026-12-08, cpu-slow-report.js): scheduleAI times engine.auto() and calls this only for a
// decision over 500 ms. It only notes it on the duel's replay (record.cpuSlow), which rides along with the replays and
// behaviour flags the player sends. Nothing is uploaded on its own (user, 2026-12-08: "No flag, replay only").
function cpuDecisionSlow(pending, response, elapsed) {
  try {
    const record = engine?.replayRecord;
    if (!record) return;
    const code = decisionCard(pending, response, { M, I, B });
    noteSlowDecision(record, elapsed, {
      kind: promptKind(M, pending?.type),
      card: code
        ? engine.name?.(code) || card(code)?.name || "Card " + code
        : null,
      step: record.responses?.length ?? null,
      turn: snapshot?.turn ?? engine?.turn ?? null,
    });
  } catch (e) {
    console.warn("Slow CPU report:", e.message);
  }
}
// Hidden chain window watch (flag bcdb8b38, 2026-11-29: "freezing" in the opponent's Draw Phase with the player's own Set
// Jar of Greed window pending; the engine and the CPU were fine). A window the Chain setting does not show is answered by
// scheduleAI, at once or after the Response Window. If one is still pending 3 seconds later with nothing on screen, it is
// answered the same way, so a missed timer can never leave the duel waiting on a prompt the player cannot see.
let hiddenChainWatch = null;
setInterval(() => {
  const pending = engine?.pending;
  if (
    screen !== "duel" ||
    tagUI ||
    lesson ||
    cpuViewer ||
    busy ||
    duelEnding ||
    !pending ||
    pending.type !== M.SELECT_CHAIN ||
    pending.player !== 0 ||
    document.hidden ||
    modal.open ||
    inspectionPaused() ||
    heldAlwaysChain ||
    heldChainPrompt ||
    stagedChoice ||
    offerChain(pending)
  ) {
    hiddenChainWatch = null;
    return;
  }
  if (
    hiddenChainWatch?.engine !== engine ||
    hiddenChainWatch.pending !== pending
  ) {
    hiddenChainWatch = { engine, pending: pending, since: Date.now() };
    return;
  }
  if (Date.now() - hiddenChainWatch.since < 3000) return;
  hiddenChainWatch = null;
  const response = automaticChainResponse(pending, true, M, R);
  if (response) {
    console.warn(
      "Answered a hidden chain window that was still pending",
      pending,
    );
    respond(response);
  }
}, 1000);

let duelEnding = false;

// Each ending (this win hold, the DEFEAT overlay, the card-win finale) runs 150 ms past its animation, so
// the last effects and sounds finish before the next screen.
// The steps between a duel's last move and its result (Discord, Dec 13: with the "Rogue Duelist Expanded" mod a won duel
// never went on to the rewards and the shop; Surrender after the win got out of it). A step that fails or never ends (a
// mod's line, picture, sound or coin feat) is skipped, after 20 seconds at most, so the result is always sent; a result
// that fails lets Surrender and the menus work again instead of leaving the finished duel on screen.
async function endStep(step, ms = 20000) {
  let timer;
  try {
    await Promise.race([
      Promise.resolve().then(step),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          console.warn(
            "Duel end: a step took over " + ms + " ms and was skipped",
          );
          resolve();
        }, ms);
      }),
    ]);
  } catch (error) {
    console.error("Duel end step failed:", error);
  } finally {
    clearTimeout(timer);
  }
}
async function completeDuel(winner) {
  if (duelEnding) return;
  duelEnding = true;
  setLiveRitualSummons(0);
  await waitForInspection();
  clearTimeout(aiTimer);
  if (winner === 0) await endStep(() => updateCoinMilestones());
  await endStep(() => finishDuelAnimations(engine));
  // Gun (relics_dec24b): its green screen clip plays over the field before the victory.
  if (isGunWin(snapshot.finished)) {
    removeActions();
    if (modal.open) modal.close();
    await endStep(() =>
      playGunWin(() =>
        audioSuspended ? 0 : (state?.settings?.sound || 0) / 100,
      ),
    );
  }
  if (isCardWin(snapshot.finished)) {
    removeActions();
    if (modal.open) modal.close();
    engine.visuals = [];
    await endStep(() => playCardWin(snapshot.finished), 60000);
  } else if (winner === 0) {
    duelSound("specialsummon", 0.6);
    await duelDelay(1150);
  }
  await endStep(() => renderDuel());
  await endStep(() => modDuelEndLine(content, state.run, winner));
  await endStep(() => duelFinish(winner));
  const shopSecret = state.run.secret_challenge === "relicless",
    shinyCode = duelShiny(state.run.mobile_duel);
  try {
    await command("finish", {
      winner,
      lp: snapshot.lp[0],
      reason: snapshot.finished?.reason ?? 0,
      events: engine.summary(),
    });
  } catch (error) {
    duelEnding = false;
    throw error;
  }
  if (winner !== 0) track("defeat");
  engine.destroy();
  snapshot = null;
  clearInterval(backgroundAnimationTimer);
  backgroundAnimationTimer = null;
  if (state.run.secret_challenge) {
    go("title");
    shinyPopup(shinyCode);
    return;
  } // Beating the shopkeeper's secret hands back the run from before it, relics included (user, 2026-11-23).
  if (shopSecret) {
    go("shop");
    toast("Angry Grandpa is beaten! Your run continues with your relics.");
    shinyPopup(shinyCode);
    await notices();
    return;
  }
  // Losing an Opening Duel unlocks Shadow Betting (user, 2026-11-29): the meerkats first, then the end screen lists it.
  if (
    state.run?.content_unlocks_earned?.includes("feature:shadow-betting") &&
    !secretPlaying
  ) {
    secretPlaying = true;
    try {
      await meerkatSecretAnimation();
    } finally {
      secretPlaying = false;
    }
  }
  // Endless Mode (user, Dec 19): beating the loop challenger goes straight to the next loop's shop, not the end screen
  // (the end screen stays for the final loop, and still offers "Next Endless loop" if this step fails).
  const r = state.run;
  if (
    winner === 0 &&
    r?.stage === "complete" &&
    r.encore_won &&
    !r.final_loop &&
    !r.secret_challenge &&
    endlessAllowed(r, content)
  ) {
    try {
      await command("next-loop");
    } catch (error) {
      console.error("Next Endless loop failed:", error);
    }
  }
  go(state.run.stage === "shop" ? "shop" : "ending");
  if (winner === 0 && !modal.querySelector(".reward-screen,.reward-tally"))
    showVictoryReceipt();
  shinyPopup(shinyCode);
  await notices();
}

let rewardPresentation = null;
let rewardDeckReturn = false;

// The win window after a duel: coins earned (reward tally) with its music.
function showVictoryReceipt() {
  rewardMusic = true;
  track("packs");

  rewardPresentation?.destroy();
  rewardPresentation = null;

  dialog(
    "",
    `<section class="reward-tally">${deckMinimumNotice(state.run)}${disposedCardsNotice(state.run, { esc, cardName: (id) => card(id)?.name || "" })}${spinToWinMarkup(state.run, { content, esc, curseIconFile, cardName: (id) => card(id)?.name || "" })}<strong class="reward-tally-total">+${Number(state.run.last_gold || 0).toLocaleString()} <img class="earned-coin" src="assets/ui/coins.png" alt="coins"></strong>${(state.run.personal_bests || []).map((x) => `<p class="reward-best">${esc(x)}</p>`).join("")}<div class="reward-tally-lines">${victoryRewardsMarkup(state.run.last_rewards, content.battleBonusLabels, secretCoinLabels(), state.run.last_reward_notes)}</div><button class="primary" data-do="reward-slots" autofocus>Continue</button></section>`,
    false,
  );

  // Spin to Win's reels (relics_dec25) roll before the total counts up.
  playSpinToWin(modal.querySelector(".spin-to-win"));
  // The total counts up and the window celebrates by tier (juice.js), all inside the window.
  requestAnimationFrame(() =>
    juice.coinTally(
      modal.querySelector(".reward-tally"),
      Number(state.run.last_gold || 0),
    ),
  );
  juice.rewardText(modal, state.run.last_rewards, (weight) =>
    playCoinPickup(0.22 + 0.16 * weight),
  );
}

// Both reward screens (deck choice and card slots) reroll through the same request.
const rerollReward = async (i) => {
  if (tagUI) await tagUI.session.request("reward-reroll", i);
  else await command("reward-reroll", i);
};
// Opens the reward slot machine (choose cards after a duel); Copycat accepts its reward directly.
function showRewardSlots() {
  if (character().copycat && state.run.reward_slots?.kind !== "deck") {
    void action("reward-accept");
    return;
  }
  rewardMusic = true;
  track("packs");
  const run = state.run;
  rewardPresentation?.destroy();
  if (run.reward_slots?.kind === "deck") {
    dialog("Victory deck choice", deckRewardMarkup(run, { esc }), false);
    rewardPresentation = mountDeckRewards(
      modal.querySelector(".reward-screen"),
      {
        getRun: () => state.run,
        esc,
        volume: () => state.settings.sound / 100,
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        reroll: rerollReward,
        view: (deck) =>
          openDeckPreview(modal, deck, {
            card,
            cardButton,
            esc,
            sound: playUISound,
            detailsShown: showHdPictures,
            details: (cardInfo) =>
              `<div class="deck-inspect">${largeCardImage(cardInfo.id)}<div>${cardFacts(cardInfo)}<h4>Effect / card text</h4><p class="inspect-effect">${esc(displayCardText(cardInfo.desc))}</p>${addedArchetypeLines(cardInfo)}</div></div>`,
          }),
      },
    );
    return;
  }
  dialog(
    "",
    rewardMarkup(run, { image, name: (id) => card(id)?.name || "Card", esc }),
    false,
  );
  rewardPresentation = mountRewardSlots(modal.querySelector(".reward-screen"), {
    getRun: () => state.run,
    image,
    name: (id) => card(id)?.name || "Card",
    volume: () => state.settings.sound / 100,
    card,
    reduced:
      spinOff() || matchMedia("(prefers-reduced-motion: reduce)").matches,
    reroll: async (i) => {
      await rerollReward(i);
      playRerollSound();
    },
  });
}

modal.addEventListener("close", () => {
  if (!modal.open) {
    if (rewardDeckReturn) return;
    rewardPresentation?.destroy();
    rewardPresentation = null;
    if (rewardMusic) {
      rewardMusic = false;
      track(packPresentation ? "packs" : screenMusic());
    }
  }
});

// Sends the picked cards (pickSet) for a card, tribute or sum selection after checking the count or total is valid.
function confirmTargets() {
  const pending = engine.pending,
    indices = [...pickSet];
  if (pending.type === M.SELECT_UNSELECT_CARD)
    return respond({ type: R.SELECT_UNSELECT_CARD, index: null });
  if (pending.type === M.SELECT_SUM) {
    if (!engine.sumValid(pending, indices))
      return toast("Choose materials with a valid total.");
    return respond({ type: R.SELECT_SUM, indicies: indices });
  }
  // A relic's optional pick (Machine Duplication, 2026-12-29): ✓ uses it, so with nothing picked it takes the only card or
  // asks for one. ✕ is what skips it.
  if (!indices.length && relicSkipAsks(pending, M)) {
    if (pending.selects.length > 1)
      return toast("Choose a card, or press ✕ to skip this relic.");
    indices.push(0);
  }
  const total = indices.reduce(
    (sum, i) =>
      sum +
      (pending.type === M.SELECT_TRIBUTE
        ? pending.selects[i].release_param || 1
        : 1),
    0,
  );
  if (total < pending.min || indices.length > pending.max)
    return toast("Choose the required number of cards.");
  respond({
    type: pending.type === M.SELECT_TRIBUTE ? R.SELECT_TRIBUTE : R.SELECT_CARD,
    indicies: indices,
  });
}

// Your own Deck opens the same small menu as a card: Inspect lists the cards left in it, in the deck editor's default
// order and never in Deck order (user request 2026-11-11). The opponent's Deck stays hidden.
function deckCodes(player = 0) {
  const rows = engine?.tagFacade
    ? snapshot?.players?.[player]?.deckCards
    : player
      ? null
      : engine?.query(0, L.DECK);
  if (!rows) return null;
  return rows
    .map((entry) => card(typeof entry === "number" ? entry : entry?.code))
    .filter(Boolean)
    .sort(frameLevelName)
    .map((cardInfo) => cardInfo.id);
}
// Window listing the cards of a pile that is allowed to be looked at; says "hidden" for a hidden pile.
function showDeckList(player = 0) {
  previewLocation = null;
  const codes = deckCodes(player);
  if (!codes) return toast("This pile is hidden.");
  dialog(
    watchedName(player) ? watchedName(player) + "’s Deck" : "Your deck",
    `<div class="cardgrid pile-inspection">${codes.map((code) => `<div>${cardButton(code, `data-inspect="${code}"`)}</div>`).join("")}</div>${codes.length ? "" : "<p>This pile is empty.</p>"}`,
  );
}
// Action popup of the deck pile (buttons built with the action-pop class).
function showDeckActions(el) {
  removeActions();
  const pop = document.createElement("div");
  pop.className = "action-pop";
  // Adds a popup button that closes the popup, then runs `run`.
  const add = (label, run) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = (e) => {
      e.stopPropagation();
      removeActions();
      run();
    };
    pop.append(b);
  };
  if (!busy && pileSummons(0, "deck").length)
    add("Special Summon", () => showPile(0, "deck"));
  add("Inspect", showDeckList);
  document.body.append(pop);
  const rect = pageRect(el),
    height = pop.offsetHeight;
  pop.style.left =
    Math.max(
      3,
      Math.min(
        pageWidth() - pop.offsetWidth - 3,
        rect.left + rect.width / 2 - pop.offsetWidth / 2,
      ),
    ) + "px";
  pop.style.top = Math.max(4, rect.top - height - 8) + "px";
}
// The Graveyard takes two presses like the Deck (Discord 2026-11-23, CITYDRIVER: aiming for the Deck's Inspect button
// kept opening the Graveyard just below it): the first opens the same small menu.
function showGraveActions(el, player) {
  removeActions();
  const pop = document.createElement("div");
  pop.className = "action-pop";
  const b = document.createElement("button");
  b.textContent = "Inspect";
  b.onclick = (e) => {
    e.stopPropagation();
    removeActions();
    showPile(player, "grave");
  };
  pop.append(b);
  document.body.append(pop);
  const rect = pageRect(el),
    height = pop.offsetHeight;
  pop.style.left =
    Math.max(
      3,
      Math.min(
        pageWidth() - pop.offsetWidth - 3,
        rect.left + rect.width / 2 - pop.offsetWidth / 2,
      ),
    ) + "px";
  pop.style.top = Math.max(4, rect.top - height - 8) + "px";
}
// Thousand-Hand Rite's Ritual Monsters wait outside the Duel; the Extra Deck pile shows them as its own cards (a Ritual
// Spell summons them; with Unbound Rite each also has a Ritual Summon button, legalCardActions -> riteSummons).
const riteExtra = (player) =>
  (engine?.riteVault?.[player] || []).map((code, i) => ({
    code,
    controller: player,
    location: L.EXTRA,
    sequence: 1000 + i,
    position: 5,
    rite: true,
  }));
// Discord Dec 11 (ITranscendencEI: "how do you Special Summon ritual monsters from your extra deck ... on mobile?"): with
// them in the pile, it says how, and lists the Ritual Spells you can activate right now (the same Activate as the hand's).
function riteSpellsMarkup(player, kind) {
  if (kind !== "extra" || player !== 0 || !riteExtra(0).length) return "";
  const pending = engine.pending;
  const spells =
    !busy && pending?.player === 0 && pending.type === M.SELECT_IDLECMD
      ? (pending.activates || []).filter(
          (entry, i, all) =>
            (entry.location === L.HAND || entry.location === L.SZONE) &&
            // 0x82: TYPE_SPELL | TYPE_RITUAL (a literal: tests run this function on its own).
            (Number(card(entry.code)?.data?.type) & 0x82) === 0x82 &&
            all.findIndex(
              (x) =>
                x.location === entry.location && x.sequence === entry.sequence,
            ) === i,
        )
      : [];
  return `<p>Ritual Summon these with a Ritual Spell from your hand.</p>${
    spells.length
      ? `<div class="cardgrid pile-inspection">${spells
          .map(
            (entry) =>
              `<div>${cardButton(entry.code, `data-inspect="${entry.code}"`)}${pileActionButtons(0, entry.location, entry)}</div>`,
          )
          .join("")}</div>`
      : ""
  }`;
}
// The buttons under a card of a pile window: what can be done with it now. A card with several ways to be Special Summoned
// has one Special Summon button; the window that follows names each way (procedureOptions), as on the board.
function pileActionButtons(player, loc, { sequence, code }) {
  const isSpecial = (a) =>
    a.response.type === R.SELECT_IDLECMD &&
    a.response.action === I.SELECT_SPECIAL_SUMMON;
  return legalCardActions(player, loc, sequence, code)
    .filter((a, i, all) => !isSpecial(a) || all.findIndex(isSpecial) === i)
    .map(
      (a) =>
        `<button data-do="pile-action" data-address="${player},${loc},${sequence},${code}" data-action="${a.response.action}" data-index="${a.response.index}">${esc(a.label.split(" · ")[0])}</button>`,
    )
    .join("");
}
// The same buttons in the card's own window when it was opened from a pile (Sir Klackles, Discord 2026-12-28).
function addPileActions(card) {
  const buttons = card
      ?.closest?.(".pile-inspection > div")
      ?.querySelectorAll('[data-do="pile-action"]'),
    effect = modal.querySelector(".inspect .inspect-effect");
  if (!buttons?.length || !effect) return;
  const row = document.createElement("div");
  row.className = "inspect-pile-actions";
  row.append(...[...buttons].map((button) => button.cloneNode(true)));
  effect.after(row);
}
// A watched CPU duel (watchPresenter) shows each side under its duelist's name, and both Decks and Extra Decks (Xaddgx, Dec 15).
const watchedName = (player) =>
  tagUI?.watching ? snapshot?.tag?.names?.[player]?.[0] || "" : "";
// Window with the cards of a graveyard, banished zone, Extra Deck or Deck pile (Deck shows only self-summoning cards).
function showPile(player, kind) {
  previewLocation = null;
  if (
    kind === "grave" &&
    !tagUI?.watching &&
    questionHidesGrave(engine, player)
  )
    return toast("This pile is hidden.");
  if (kind === "deck" && tagUI?.watching) return showDeckList(player);
  // The Deck stays hidden; it only lists the cards that can Special Summon themselves from it right now.
  if (kind === "deck") {
    // A card with two ways to be Summoned is listed twice: once is enough here.
    const summons = (busy ? [] : pileSummons(player, "deck")).filter(
      (entry, i, all) =>
        all.findIndex((x) => x.sequence === entry.sequence) === i,
    );
    if (!summons.length) return toast("This pile is hidden.");
    return dialog(
      "Special Summon from your Deck",
      `<div class="cardgrid pile-inspection pile-pictures">${summons
        .map(
          (entry) =>
            `<div>${cardButton(entry.code, `data-inspect="${entry.code}"`)}${pileActionButtons(0, L.DECK, entry)}</div>`,
        )
        .join("")}</div>`,
    );
  }
  const watching = !!tagUI?.watching;
  if (kind === "extra" && player === 1 && !watching)
    return toast("This pile is hidden.");
  cardOwner = shinySide(null, player);
  try {
    let cards =
      kind === "extra"
        ? [...engine.query(player, L.EXTRA), ...riteExtra(player)]
        : snapshot.players[player][kind];
    cards = cards.filter(Boolean);
    dialog(
      (watchedName(player)
        ? watchedName(player) + "’s "
        : player
          ? "Opponent’s "
          : "Your ") +
        { extra: "Extra Deck", grave: "Graveyard", banished: "Banished cards" }[
          kind
        ],
      `<div class="cardgrid pile-inspection pile-pictures">${cards
        .map((entry) =>
          player === 0 ||
          watching ||
          kind === "grave" ||
          entry.position & POS_FACEUP
            ? `<div>${cardButton(entry.code, `data-inspect="${entry.code}" data-location="${player},${entry.location ?? { extra: L.EXTRA, grave: L.GRAVE, banished: L.REMOVED }[kind]},${entry.sequence}"`)}${
                busy
                  ? ""
                  : pileActionButtons(
                      player,
                      entry.location ??
                        { extra: L.EXTRA, grave: L.GRAVE, banished: L.REMOVED }[
                          kind
                        ],
                      entry,
                    )
              }</div>`
            : '<img src="assets/card-back.jpg" alt="Face-down banished card">',
        )
        .join(
          "",
        )}</div>${cards.length ? "" : "<p>This pile is empty.</p>"}${riteSpellsMarkup(player, kind)}`,
    );
  } finally {
    cardOwner = 0;
  }
}

// Inspection is read-only and must not wait for CPU actions or animations.
// Pressing a card on the duel board (mouse, left button) shows its preview, even before the click.

document.addEventListener(
  "pointerdown",
  (e) => {
    if (e.button !== 0 || screen !== "duel") return;
    const el = e.target.closest("[data-preview]");
    if (el && !modal.contains(el)) setPreview(el.dataset.preview, el);
  },
  true,
);

// Hovering a card with the mouse or a stylus previews it (touch does not; jTiKey, Discord 2026-12-30: the stylus did not).
document.addEventListener("pointerover", (e) => {
  if (e.pointerType === "touch") return;
  const x = e.target.closest("[data-preview]");
  if (x && screen === "duel") setPreview(x.dataset.preview, x);
});

// Pressing the chain toggle button acts on press (not release) and toggles the chain mode.
document.addEventListener(
  "pointerdown",
  (e) => {
    if (e.button !== 0 || !e.target.closest('[data-do="toggle-chain"]')) return;
    e.preventDefault();
    action("toggle-chain");
  },
  true,
);

// Right mouse press on the duel board: holding it temporarily means no chain.
document.addEventListener(
  "pointerdown",
  (e) => {
    if (screen !== "duel" || e.pointerType !== "mouse" || e.button !== 2)
      return;
    e.preventDefault();
    rightClickPointer = e.pointerId;
    rightClickDownAt = performance.now();
    clearTimeout(rightClickHoldTimer);
    rightClickHoldTimer = setTimeout(() => {
      rightClickHoldTimer = 0;
      if (
        rightClickPointer === e.pointerId &&
        screen === "duel" &&
        e.buttons & 2
      )
        setRightClickNoChain(true);
    }, 300);
  },
  true,
);

// Hold to read a card on a touch screen (hold-to-read.js; 冷到零度 C's mod, built in with permission, user 2026-12-11).
const holdToRead = installHoldToRead({
  modal,
  enabled: () => state?.settings?.holdToRead !== false,
  inDuel: () => screen === "duel",
  open: (el) =>
    inspectElement(el) && modal.open ? modal.querySelector(".inspect") : null,
  close: (panel) => {
    if (modal.open && modal.contains(panel)) closeDialog();
  },
});

document.addEventListener(
  "pointerdown",
  (e) => {
    if (
      screen !== "duel" ||
      modal.open ||
      chainMode !== "never" ||
      rightClickNoChain ||
      e.button !== 0 ||
      !["mouse", "touch"].includes(e.pointerType) ||
      e.target.closest('[data-do="toggle-chain"]') ||
      holdToRead.startsHold(e)
    )
      return;
    heldChainPointer = e.pointerId;
    clearTimeout(heldChainTimer);
    heldChainTimer = setTimeout(() => {
      heldChainTimer = 0;
      if (
        heldChainPointer === e.pointerId &&
        screen === "duel" &&
        (e.pointerType !== "mouse" || e.buttons & 1)
      )
        setHeldAlwaysChain(true);
    }, 300);
  },
  true,
);

// Ends the right-click "no chain" mode when that pointer is released.
function releaseRightClickNoChain(e) {
  if (
    e?.pointerId != null &&
    rightClickPointer != null &&
    e.pointerId !== rightClickPointer
  )
    return;
  if (e?.type === "pointerup" && e.buttons & 2) return;
  clearTimeout(rightClickHoldTimer);
  rightClickHoldTimer = 0;
  rightClickPointer = null;
  setRightClickNoChain(false);
}
// Pointer release, cancel and window blur end the held chain modes.
window.addEventListener(
  "pointerup",
  (e) => {
    releaseHeldAlwaysChain(e);
    releaseRightClickNoChain(e);
  },
  true,
);
window.addEventListener(
  "pointercancel",
  (e) => {
    releaseHeldAlwaysChain(e);
    releaseRightClickNoChain(e);
  },
  true,
);
window.addEventListener(
  "blur",
  () => {
    releaseHeldAlwaysChain();
    releaseRightClickNoChain();
  },
  true,
);
document.addEventListener(
  "visibilitychange",
  () => {
    if (document.hidden) {
      releaseHeldAlwaysChain();
      releaseRightClickNoChain();
    }
  },
  true,
);
// Duel screen: the browser's context menu is suppressed.
document.addEventListener(
  "contextmenu",
  (e) => {
    if (screen === "duel") e.preventDefault();
  },
  true,
);

// Runs `change` (the action `name`). New Run goes behind the hexagons (hexagon-curtain.js); every other screen keeps its
// quick fade (user, 2026-12-30).
const changeScreen = (name, change) =>
  name === "characters" && screen !== "duel" && screen !== "tag"
    ? withHexagonCurtain({ app, dialog: modal, change })
    : change();

// The main click router: finds the button, data-do element or inspect target under the click and passes its data-do value to action().
document.addEventListener("click", async (e) => {
  if (e.detail > 0 && e.target.closest('[data-do="toggle-chain"]')) return;
  if (!e.target.closest('[data-do="shopkeeper-secret"]')) shopkeeperTaps = 0;
  const el = e.target.closest(
    "button,[data-do],[data-inspect],[data-open-pack]",
  );
  if (!el) return;
  if (el.dataset.pile && isMenuSecondTap()) return;
  if (screen === "duel" && el.dataset.preview && !modal.contains(el))
    setPreview(el.dataset.preview, el);
  if (
    busy &&
    screen === "duel" &&
    !modal.contains(el) &&
    el.dataset.do !== "duel-options" &&
    el.dataset.do !== "toggle-chain" &&
    el.dataset.do !== "toggle-autobattle" &&
    el.dataset.do !== "golden-card" &&
    el.dataset.do !== "log" &&
    el.dataset.do !== "duel-emotes" &&
    el.dataset.do !== "active-curses" &&
    el.dataset.do !== "curse-info" &&
    el.dataset.do !== "relic-detail"
  ) {
    // Busy blocks duel commands, never read-only card inspection.

    if (el.dataset.inspect) {
      setPreview(+el.dataset.inspect, el);
      inspect(+el.dataset.inspect);
      if (screen === "duel") addPileActions(el);
    } else if (el.dataset.pile) {
      const [player, kind] = el.dataset.pile.split(",");
      if (kind === "deck" && +player === 0) showDeckActions(el);
      else if (kind === "grave") showGraveActions(el, +player);
      else showPile(+player, kind);
    } else if (
      el.dataset.code &&
      (el.dataset.zone || el.dataset.hand !== undefined)
    ) {
      const address = el.dataset.zone
        ? el.dataset.zone.split(",").map(Number)
        : [0, L.HAND, +el.dataset.hand];

      setPreview(+el.dataset.code, el);
      doubleTap(
        el.dataset.zone ? "z" + el.dataset.zone : "h" + el.dataset.hand,
        +el.dataset.code,
      );
    }

    return;
  }

  try {
    if (el.dataset.menu !== undefined) {
      const index = +el.dataset.menu;
      if (index !== menuIndex) {
        titleMotion.select(index);
      } else {
        if (menu[index][4] === "settings") playUISound("inspect-open");
        else menuSelectionSound();
        await titleMotion.open(el, () =>
          changeScreen(menu[index][4], () => action(menu[index][4], el, true)),
        );
      }
      return;
    }

    if (el.dataset.character !== undefined) {
      const next = +el.dataset.character;
      if (next !== selected) copycatTaps = 0;
      selected = next;
      effect();
      renderCharacters();
      if (selected === 37) await copycatSecret();
      return;
    }

    if (el.dataset.inspect) {
      if (screen === "duel") setPreview(+el.dataset.inspect, el);
      inspect(+el.dataset.inspect);
      if (screen === "duel") addPileActions(el);
      return;
    }

    if (el.dataset.openPack !== undefined) {
      effect(true);
      openDraftPack(+el.dataset.openPack, true);
      return;
    }

    if (el.dataset.pick !== undefined) {
      if (e.detail === 0 && !e.pointerType && !modal.open) {
        flushDraftTap();
        await queueDeckTap(el);
      }
      return;
    }

    if (el.dataset.draftTab !== undefined) {
      draftTab = el.dataset.draftTab;
      if (deckSearches.draft) delete deckSearches.draft.frame;
      renderDraft();
      return;
    }
    if (el.dataset.modDeckButton !== undefined) {
      await runModDeckButton(el.dataset.modDeckButton);
      return;
    }

    if (el.dataset.reactions !== undefined) {
      chooseReaction(
        el.dataset.reactions.split(",").filter(Boolean).map(Number),
      );
      return;
    }

    if (el.dataset.fieldTarget !== undefined && el.dataset.hand !== undefined) {
      chooseTarget(+el.dataset.fieldTarget);
      return;
    }

    if (el.dataset.hand !== undefined) {
      if (doubleTap("h" + el.dataset.hand, +el.dataset.code)) return;
      if (
        tapActivateOpponentChain(0, L.HAND, +el.dataset.hand, +el.dataset.code)
      )
        return;
      showCardActions(el, 0, L.HAND, +el.dataset.hand, +el.dataset.code);
      return;
    }

    if (el.dataset.fieldTarget !== undefined) {
      chooseTarget(+el.dataset.fieldTarget);
      return;
    }

    if (el.dataset.zone) {
      const [player, loc, seq] = el.dataset.zone.split(",").map(Number),
        pending = engine.pending;
      if (
        pending?.player === 0 &&
        [M.SELECT_PLACE, M.SELECT_DISFIELD].includes(pending.type)
      ) {
        const found = engine
          .choices(pending)
          .find(
            (a) =>
              a.response.places?.[0]?.player === player &&
              a.response.places[0].location === loc &&
              a.response.places[0].sequence === seq,
          );
        if (found) {
          const place = found.response.places[0];
          const index = placeSet.findIndex(
            (x) =>
              x.player === player && x.location === loc && x.sequence === seq,
          );
          if (index >= 0) placeSet.splice(index, 1);
          else if (placeSet.length < (pending.count || 1)) placeSet.push(place);
          else placeSet = [place];
          if (placeSet.length === (pending.count || 1))
            return respond({ ...found.response, places: [...placeSet] });
          renderDuel();
        }
        return;
      }
      if (el.dataset.code) {
        if (doubleTap("z" + el.dataset.zone, +el.dataset.code)) return;
        if (tapActivateOpponentChain(player, loc, seq, +el.dataset.code))
          return;
        showCardActions(el, player, loc, seq, +el.dataset.code);
      }
      return;
    }

    if (el.dataset.pile) {
      const [player, kind] = el.dataset.pile.split(",");
      if (kind === "deck" && +player === 0) showDeckActions(el);
      else if (kind === "grave") showGraveActions(el, +player);
      else showPile(+player, kind);
      return;
    }

    if (el.dataset.phase) {
      const phase = +el.dataset.phase,
        a = phaseAction(phase);
      if (phase === 8) battlePhaseNotice(a); // 8: PHASE_BATTLE_START (tests read this line)
      if (a) respond(a.response);
      return;
    }

    if (el.dataset.target !== undefined) {
      chooseTarget(+el.dataset.target);
      return;
    }

    if (el.dataset.do)
      await changeScreen(el.dataset.do, () => action(el.dataset.do, el));
  } catch (err) {
    toast(err.message);
    console.error(err);
  }
});

// Hidden coin feats (duel_rewards.SECRET): never listed until earned, then marked as found.
const secretCoinLabels = () =>
  (content.secretCoinRules || []).map((rule) => rule.label);
// Markup of the Coin bonuses window: every campaign coin rule (earned, not yet, or decided at victory), then the other
// bonuses earned this duel; PvP says it pays no coins.
function coinBonusMarkup(earned = {}) {
  const rules = content.battleCoinRules || [],
    pvp = !!snapshot?.tag?.pvp,
    won = snapshot?.finished?.player === 0;

  const extra = Object.entries(earned).filter(
    ([label]) => !rules.some((rule) => rule.label === label),
  );

  const count = rules.filter((x) => Object.hasOwn(earned, x.label)).length,
    total =
      rules.reduce(
        (total, x) => total + (Object.hasOwn(earned, x.label) ? x.coins : 0),
        0,
      ) + extra.reduce((total, [, amount]) => total + (+amount || 0), 0);

  // One bonus: label, note, coins.
  const row = (label, value, note) =>
    `<div class="coin-bonus-row ${value ? "earned" : ""}" role="listitem"><span>${esc(label)}<small>${note}</small></span><b>${value > 0 ? "+" : ""}${value}<img src="assets/ui/coins.png" alt="coins"></b></div>`;

  return `<div class="coin-bonus-summary"><b>${pvp ? "No campaign coins in PvP" : `${count} / ${rules.length} bonuses earned · ${total >= 0 ? "+" : ""}${total} coins`}</b><p>${pvp ? "These bonuses apply to campaign duels." : "Bonuses are paid if you win. Victory adds 30 coins; tiers stack, up to 400 total before relic modifiers. Early wins earn up to 205 extra coins. Turn penalties increase after turns 10, 20, 30 and onward. See the shop coin scorecard for amounts."}</p></div><div class="coin-bonus-list" role="list" tabindex="0">${rules
    .map((x) => {
      const got = !pvp && Object.hasOwn(earned, x.label);
      return row(
        x.label,
        got ? x.coins : x.coins,
        x.label &&
          (got
            ? "✓ Earned"
            : x.victoryOnly && !won
              ? "Decided at victory"
              : "Not yet earned"),
      );
    })
    .join(
      "",
    )}${extra.map(([label, value]) => row(label, value, label.startsWith("Ancient Treasure") ? "Earned by card effect" : secretCoinLabels().includes(label) ? "Hidden feat!" : "Decided at victory")).join("")}</div>`;
}

// Redraws an open Coin bonuses window with new totals, keeping the list's scroll.
function refreshCoinBonuses(earned) {
  const panel = modal.querySelector(".coin-bonuses");
  if (modal.open && panel) {
    const list = panel.querySelector(".coin-bonus-list"),
      scroll = list?.scrollTop || 0;
    panel.innerHTML = coinBonusMarkup(earned);
    panel.querySelector(".coin-bonus-list").scrollTop = scroll;
  }
}

// Coin bonuses in duel Options: asks Python (reward-progress) what this duel has earned so far and opens the window.
async function showCoinBonuses() {
  const owner = engine;
  if (!owner || !snapshot) return;
  let earned = {};

  if (!snapshot.tag?.pvp) {
    const run = state.run,
      events = owner.tagFacade ? snapshot.tag.rewardEvents : owner.summary();
    if (py && events)
      earned = await command("reward-progress", {
        run: {
          lp: snapshot.lp[0],
          round: run.round,
          character: run.character,
          guaranteed: run.guaranteed,
          artifacts: run.artifacts,
          encore_active: run.encore_active,
        },
        events,
        victory: snapshot.finished?.player === 0,
      });
  }

  if (owner !== engine || screen !== "duel") return;

  dialog(
    "Coin bonuses",
    `<section class="coin-bonuses">${coinBonusMarkup(earned)}</section>`,
  );
}

// Pack favourites per character (magna98, user 2026-11-21): the shop (solo and Tag), pack details and card sources during a
// run star packs for the run's character; Collection shows every character's stars, and its star opens a character list.
const packName = (id) => packInfo(id)?.name || id;
// The duelist whose favourite packs are being edited: the run's own duelist, or null on the Collection screen.
function favouriteCharacter() {
  const view = tagUI?.view?.run;
  if (tagUI) return Number.isInteger(view?.character) ? view.character : null;
  return screen !== "collection" && Number.isInteger(state?.run?.character)
    ? state.run.character
    : null;
}
let favouritesMigrated = false;
// Loads this duelist's favourite packs from settings, migrating the old shape once (pack-favourites.js).
function loadActiveFavourites() {
  if (!favouritesMigrated && state?.settings && content?.playable?.length) {
    favouritesMigrated = true;
    if (migrateFavouritePacks(state.settings, content.playable))
      setTimeout(() => {
        void command("settings", state.settings).catch(() => {});
      });
  }
  const i = favouriteCharacter();
  loadFavouritePacks(
    i == null
      ? allFavouritePacks(state?.settings)
      : packsFor(state?.settings, i),
    everyonesFavouritePacks(state?.settings, content?.playable),
  );
}
// Redraws one pack's stars in place (Collection and an open pack window keep their scroll position).
function refreshPackStars(id) {
  for (const b of document.querySelectorAll(
    `[data-do="pack-favourite"][data-pack="${CSS.escape(id)}"]`,
  )) {
    if (b.classList.contains("pack-fav-toggle"))
      b.outerHTML = packFavouriteToggle(id);
    else {
      const cls = [...b.classList]
        .filter(
          (name) => !["pack-fav", "fav-pop", EVERYONES_CLASS].includes(name),
        )
        .join(" ");
      b.closest(".collection-pack")?.classList.toggle(
        "favourite-pack",
        isFavouritePack(id),
      );
      b.outerHTML = packStar(id, packInfo(id)?.name, cls);
    }
  }
}
// Stars a pack everywhere it shows: shop shelves (solo and Tag), Collection › Packs and an open pack details window.
async function togglePackFavourite(id, anchor = null) {
  if (!id || !content.packs.some((pack) => pack.id === id)) return;
  const index = favouriteCharacter();
  if (index == null) {
    openFavouritePicker(id, anchor);
    return;
  }
  const adding = !packsFor(state.settings, index).includes(id),
    name = packInfo(id).name;
  setPackFavourite(state.settings, index, id, adding);
  loadActiveFavourites();
  playUISound(adding ? "shop-select" : "window-close");
  toast(
    adding
      ? `★ ${name} added to favourites`
      : `${name} removed from favourites`,
  );
  for (const b of modal.querySelectorAll(
    '.pack-fav-toggle[data-do="pack-favourite"]',
  ))
    b.outerHTML = packFavouriteToggle(b.dataset.pack);
  for (const b of modal.querySelectorAll(
    '.source-pack .pack-fav[data-do="pack-favourite"]',
  ))
    b.outerHTML = packStar(b.dataset.pack, packInfo(b.dataset.pack)?.name);
  if (tagUI) tagUI.render?.();
  else if (screen === "shop") renderShop();
  for (const b of document.querySelectorAll(
    `[data-do="pack-favourite"][data-pack="${CSS.escape(id)}"]`,
  )) {
    b.classList.remove("fav-pop");
    void b.offsetWidth;
    b.classList.add("fav-pop");
  }
  try {
    await command("settings", state.settings);
  } catch (error) {
    toast(error.message);
  }
}
// The Collection's character list (user, 2026-11-21): tick the characters to star the pack for, or Select all. Inside a
// window it opens under the window's star row; on Collection tiles it drops down from the star.
let favPicker = null,
  favPickerSave = 0;
// Markup of the popup that lists duelists with a check for each who has this pack as a favourite.
function favouritePickerMarkup(id) {
  const chars = content.playable || [],
    favourites = new Set(favouriteCharacters(state.settings, id, chars)),
    all = chars.length && chars.every((i) => favourites.has(i));
  return `<div class="fav-picker" data-fav-pack="${esc(id)}" role="group" aria-label="Favourite for"><div class="fav-picker-head"><b>Favourite for</b><label class="fav-picker-all"><input type="checkbox" data-fav-all ${all ? "checked" : ""}><span>Select all</span></label></div><div class="fav-picker-list">${chars
    .map((i) => {
      const duelist = content.characters[i];
      return `<label class="fav-picker-row"><input type="checkbox" data-fav-char="${i}" ${favourites.has(i) ? "checked" : ""}><img loading="lazy" src="assets/${esc(duelist.sprite)}" alt=""><span>${esc(duelist.name)}</span></label>`;
    })
    .join(
      "",
    )}</div><div class="fav-picker-foot"><button type="button" data-fav-done>Done</button></div></div>`;
}
// Removes the favourite-pack popup.
function closeFavouritePicker() {
  if (!favPicker) return;
  const id = favPicker.dataset.favPack;
  favPicker.remove();
  favPicker = null;
  document.removeEventListener("pointerdown", favPickerOutside, true);
  if (
    screen === "collection" &&
    collectionKind === "packs" &&
    collectionFavouritePacks &&
    !modal.open
  )
    renderCollection();
  else refreshPackStars(id);
}
// A tap outside the favourite-pack picker (other than a pack's star button) closes it.
function favPickerOutside(e) {
  if (
    favPicker &&
    !favPicker.contains(e.target) &&
    !e.target.closest?.('[data-do="pack-favourite"]')
  )
    closeFavouritePicker();
}
// Opens the character checklist for starring pack id (the same pack again closes it): inside a window it opens under
// the pack's row, elsewhere as a dropdown by the anchor. Outside taps are watched from the next tick, so the opening
// tap does not close it.
function openFavouritePicker(id, anchor) {
  const same = favPicker?.dataset.favPack === id;
  closeFavouritePicker();
  if (same) return;
  const holder = document.createElement("div");
  holder.innerHTML = favouritePickerMarkup(id);
  favPicker = holder.firstElementChild;
  const inline = anchor?.closest("dialog")
    ? anchor.closest(".pack-fav-row") || anchor.closest(".source-packs")
    : null;
  if (inline) {
    favPicker.classList.add("inline");
    inline.after(favPicker);
  } else {
    favPicker.classList.add("dropdown");
    document.body.append(favPicker);
    const viewWidth = pageWidth(),
      viewHeight = pageHeight(),
      rect = anchor?.getBoundingClientRect
        ? pageRect(anchor)
        : {
            left: viewWidth / 2,
            right: viewWidth / 2,
            top: viewHeight / 3,
            bottom: viewHeight / 3,
          },
      width = Math.min(260, viewWidth - 16),
      below = viewHeight - rect.bottom >= Math.min(320, viewHeight * 0.5);
    favPicker.style.left =
      Math.max(8, Math.min(viewWidth - width - 8, rect.right - width)) + "px";
    favPicker.style.width = width + "px";
    if (below) favPicker.style.top = rect.bottom + 4 + "px";
    else favPicker.style.bottom = viewHeight - rect.top + 4 + "px";
    favPicker.style.maxHeight =
      Math.min(
        360,
        Math.max(180, (below ? viewHeight - rect.bottom : rect.top) - 16),
      ) + "px";
  }
  setTimeout(() =>
    document.addEventListener("pointerdown", favPickerOutside, true),
  );
}
// Checkboxes in the favourite-pack picker.
document.addEventListener("change", (e) => {
  const box = e.target.closest?.(".fav-picker");
  if (!box) return;
  const id = box.dataset.favPack,
    chars = content.playable || [];
  if (e.target.matches("[data-fav-all]")) {
    for (const i of chars)
      setPackFavourite(state.settings, i, id, e.target.checked);
    for (const checkbox of box.querySelectorAll("[data-fav-char]"))
      checkbox.checked = e.target.checked;
  } else if (e.target.matches("[data-fav-char]")) {
    setPackFavourite(
      state.settings,
      +e.target.dataset.favChar,
      id,
      e.target.checked,
    );
    box.querySelector("[data-fav-all]").checked = chars.every((i) =>
      packsFor(state.settings, i).includes(id),
    );
  } else return;
  loadActiveFavourites();
  refreshPackStars(id);
  playUISound(e.target.checked ? "shop-select" : "window-close");
  clearTimeout(favPickerSave);
  favPickerSave = setTimeout(() => {
    command("settings", state.settings).catch((error) => toast(error.message));
  }, 400);
});
// Done button of the favourite-pack picker.
document.addEventListener("click", (e) => {
  if (e.target.closest?.("[data-fav-done]")) closeFavouritePicker();
});
// Escape closes the favourite-pack picker before anything else.
document.addEventListener(
  "keydown",
  (e) => {
    if (e.key === "Escape" && favPicker) {
      e.preventDefault();
      e.stopPropagation();
      closeFavouritePicker();
    }
  },
  true,
);
// The click/tap router: every button's data-do value arrives here as `a` (el = the button, silent = no click sound).
// One long chain of `if (a === 'name')` branches, grouped roughly by screen; each branch usually calls a backend command and redraws.
async function action(a, el = { dataset: {} }, silent = false) {
  if (slotCommands && SLOT_ACTIONS.has(a)) return;
  // The header X on Settings is its Back button (user, 2026-11-24): opened from a run (or a Tag room) it returns there
  // instead of leaving to the main menu; opened from the main menu, Back goes to the main menu anyway.
  if (a === "title" && screen === "settings") a = "settings-back";
  // Star on a pack: toggles it as a favourite of the current duelist.
  if (a === "pack-favourite") {
    void togglePackFavourite(
      el.dataset.pack,
      el instanceof Element ? el : null,
    );
    return;
  }
  if (a === "shop-favs-clear") {
    const i = favouriteCharacter();
    if (i == null) return;
    clearPackFavourites(state.settings, i);
    loadActiveFavourites();
    playUISound("window-close");
    toast("Favourite packs cleared for this duelist");
    if (tagUI) tagUI.render?.();
    else if (screen === "shop") renderShop();
    try {
      await command("settings", state.settings);
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (a === "card-lookup") {
    showCardLookup();
    return;
  }
  // First tap on a shop relic's banish button arms it (a second tap on it banishes).
  if (a === "relic-banish-arm") {
    const i = +el.dataset.index;
    banishArmed = banishArmed === i ? null : i;
    playUISound(banishArmed === null ? "window-close" : "shop-select");
    renderShop();
    return;
  }
  // Banishes the armed shop relic through the backend (it will not be offered again).
  if (a === "relic-banish") {
    if (busy) return;
    busy = true;
    const i = +el.dataset.index;
    banishArmed = null;
    try {
      await command("relic-banish", i);
      playUISound("window-close");
      renderShop();
    } finally {
      busy = false;
    }
    return;
  }
  // Locks or unlocks a shop relic so a reroll keeps it.
  if (a === "relic-lock") {
    if (busy) return;
    busy = true;
    try {
      await command("relic-lock", +el.dataset.index);
      renderShop();
      app
        .querySelector(`.relic-lock[data-index="${el.dataset.index}"]`)
        ?.classList.add("fav-pop");
    } finally {
      busy = false;
    }
    return;
  }
  // Toggles the Collection's favourite-packs-only view.
  if (a === "collection-favourite-packs") {
    collectionFavouritePacks = !collectionFavouritePacks;
    renderCollection();
    return;
  }
  // Before any await: browsers only allow an image clipboard write during the tap.
  // Discord Dec 11 (Iceberg): a lost run's card swaps its cause of defeat for the final deck.
  if (a === "run-card-deck") {
    void toggleRunCardDeck(viewedRun ? modal : app);
    return;
  }
  if (a === "save-run-deck") {
    askRunDeckName();
    return;
  }
  if (a === "run-deck-list") {
    showRunDeckList(state.run);
    return;
  }
  if (a === "run-card-view") {
    showRunCard(runHistoryRows()[+el.dataset.index]);
    return;
  }
  if (a === "run-details") {
    toggleRunDetails(el, () =>
      runDetailsMarkup(runHistoryRows()[+el.dataset.index]),
    );
    void markRunReplays();
    return;
  }
  // Copy and Save under the run card (ending screen, or a past run's card in a window): image to clipboard, or a file.
  if (a === "copy-run-card" || a === "save-run-card") {
    const root = viewedRun ? modal : app,
      shown = viewedRun || state.run,
      status = root.querySelector(".run-card-status"),
      name = runCardName(shown, content);
    (a === "save-run-card" ? saveRunCard : copyRunCard)(
      root.querySelector(".run-card-canvas"),
      name,
    )
      .then((message) => {
        if (status) status.textContent = message;
      })
      .catch((e) => {
        if (status)
          status.textContent = e.message || "Could not copy the image.";
      });
    return;
  }

  if (!silent && ["settings", "duel-settings"].includes(a)) {
    playUISound("inspect-open");
    silent = true;
  } else if (!silent && ["title", "pause"].includes(a)) {
    menuSelectionSound();
    silent = true;
  }

  // Opens the duel log window.
  if (a === "log") {
    /* The song that is playing, at the top of the log (Colonelwheel on Discord, Dec 17; user, Dec 19) */ const song =
        state.settings?.music && !music.paused && currentPick
          ? soundtrackById(currentPick)
          : null,
      songLine =
        currentPick && state.settings?.music && !music.paused
          ? `<p class="log-song"><span aria-hidden="true">♪</span> ${esc(song?.title || currentPick)}${song?.game ? ` <small>${esc(song.game)}</small>` : ""}</p>`
          : "";
    dialog(
      "Duel log",
      songLine +
        duelLogMarkup(
          engine?.logs || [],
          content.cards,
          image,
          engine?.logCodes,
        ),
    );
    return;
  }

  // Tapping a log entry previews the cards it names.
  if (a === "log-action") {
    const ids = (el.dataset.cards || "")
      .split(",")
      .map(Number)
      .filter((id) => card(id));
    previewLocation = null;

    if (ids.length === 1) {
      inspect(ids[0]);
      return;
    }

    const previous = modal.open
      ? {
          nodes: [...modal.childNodes],
          scroll: modal.scrollTop,
          focus: document.activeElement,
          parent: inspectParent,
        }
      : null;

    dialog(
      "Cards in this action",
      `<div class="log-cards"><p>${esc(el.querySelector("span")?.textContent || "")}</p><div class="cardgrid">${ids.map((id) => cardButton(id, `data-inspect="${id}"`)).join("")}</div></div>`,
    );
    inspectParent = previous;
    return;
  }

  // Opens the reward slot window.
  if (a === "reward-slots") {
    showRewardSlots();
    return;
  }

  // Accepts the reward slot choice.
  if (a === "reward-accept") {
    if (modal.querySelector('[data-do="reward-accept"]')?.disabled) return;
    if (tagUI)
      await tagUI.session.request(
        "reward-accept",
        rewardPresentation?.selected,
      );
    else await command("reward-accept", rewardPresentation?.selected);
    rewardPresentation?.destroy();
    rewardPresentation = null;
    modal.close();
    render();
    await showFreePacks();
    return;
  }

  // Shows the cards behind a reward slot.
  if (a === "reward-details") {
    const previous = {
      nodes: [...modal.childNodes],
      scroll: modal.scrollTop,
      focus: document.activeElement,
      parent: inspectParent,
    };
    dialog(
      "Victory coin breakdown",
      victoryRewardsMarkup(
        state.run.last_rewards,
        content.battleBonusLabels,
        secretCoinLabels(),
        state.run.last_reward_notes,
      ),
    );
    inspectParent = previous;
    return;
  }

  // Shows the deck while a reward is pending.
  if (a === "reward-deck") {
    if (
      !modal.querySelector(".reward-screen") ||
      !state.run?.reward_slots?.pending
    )
      return;
    rewardDeckReturn = true;
    modal.close();
    go("draft");
    return;
  }

  // Returns from the deck view to the reward window.
  if (a === "reward-return") {
    if (!rewardDeckReturn) return;
    go(state.run.stage === "shop" ? "shop" : "ending");
    return;
  }

  // Closes the reward sub-window.
  if (a === "reward-overlay-close") {
    closeRewardOverlay();
    return;
  }

  // Opens the behaviour report window.
  if (a === "flag-behaviour") return openBehaviourReport();
  // Opens the behaviour report prefilled with the stall note (the CPU did not answer in time).
  if (a === "stall-flag") {
    await openBehaviourReport(null, { kind: "Bug", text: stallNote });
    return;
  }
  // Shows another of several revealed cards large.
  if (a === "revealed-pick") return pickRevealedCard(el, revealedCardsUi);
  // Chooses what kind of flag it is (flag-window.js).
  if (a === "flag-kind") return toggleFlagKind(el);

  // Re-sends behaviour reports that failed to upload earlier.
  if (a === "send-unsent-flags") {
    const status = document.querySelector("#behaviour-status");
    try {
      const result = behaviourSession
        ? await behaviourSession.request("flag-retry")
        : await sendUnsentFlags();
      status.textContent = result.pending
        ? `${result.sent} sent; ${result.pending} still saved for retry. ${result.error || ""}`
        : `${result.sent} flag(s) sent. No unsent flags remain.`;
    } catch (e) {
      status.textContent = e.message;
    }
    return;
  }

  // Sends the drafted behaviour report.
  if (a === "send-behaviour") return sendBehaviourReport();

  // Opens the emote picker.
  if (a === "duel-emotes") {
    if (screen !== "duel") return;
    if (tagUI) {
      if (tagUI.session?.connected && !tagUI.spectating)
        openEmotePicker(
          (emoji) =>
            tagUI?.session
              .request("emote", emoji)
              .catch((e) => toast(e.message)),
          { builtInOnly: !!tagUI.isCollector },
        );
    } else openEmotePicker((emoji) => showDuelEmote(emoji, true));
    return;
  }

  // Tutorial Duel (Settings, About) or "No, teach me" in the first New Run question: starts the tutorial duel. From the
  // question, the player goes on to the character screen afterwards.
  if (a === "lesson-start" || a === "lesson-no") {
    // The question was answered: never ask again.
    if (a === "lesson-no") lessonAsked();
    closeDialog();
    await startLesson(a === "lesson-no" ? "characters" : screen);
    return;
  }
  // "Yes, start my run" in the first New Run question: no tutorial, straight to the character screen.
  if (a === "lesson-yes") {
    lessonAsked();
    closeDialog();
    go("characters");
    return;
  }
  // Leaves the tutorial duel.
  if (a === "lesson-leave") {
    closeDialog();
    await leaveLesson();
    return;
  }
  // Starts a normal run from inside the tutorial.
  if (a === "lesson-run") {
    closeDialog();
    await leaveLesson("characters");
    return;
  }
  if (lesson && a === "duel-options") {
    dialog(
      "Tutorial",
      duelOptionsMarkup(
        quickSoundSettings(),
        btn("Log", "log") +
          btn("Settings", "duel-settings") +
          btn("Leave the tutorial", "lesson-leave"),
      ),
    );
    return;
  }
  // New Run on a device that never started a run: asks once whether the player knows how to play.
  if (a === "characters" && lessonShouldAsk()) {
    dialog(
      "Play the tutorial?",
      `<p>If you are new to the card game, a short tutorial Duel teaches the phases, the kinds of cards and the basic plays.</p>${btn("Play the tutorial", "lesson-no", "", "primary")}${btn("Skip tutorial", "lesson-yes")}`,
    );
    return;
  }
  // Solo Options windows pause the duel's timers while open (inspectionPaused); online duels keep running.
  if (a === "duel-options" && !tagUI) modal.dataset.duelOptionsPause = "1";
  // Sandbox duels (startSandbox) never save: their own Options, and no checkpoint, surrender result or backend curse list.
  if (
    a === "sandbox-leave" ||
    a === "sandbox-setup" ||
    a === "sandbox-rematch" ||
    a === "sandbox-bracket"
  ) {
    closeDialog();
    await leaveSandbox(a.slice(8));
    return;
  }
  if (sandbox && screen === "duel") {
    if (["duel-options", "pause", "title", "surrender"].includes(a)) {
      if (a !== "duel-options") modal.dataset.duelOptionsPause = "1";
      clearTimeout(aiTimer);
      dialog(
        sandbox.setup.modDuel ? "Duel" : "Free Duel",
        duelOptionsMarkup(
          quickSoundSettings(),
          `${autoplayOption()}${sandbox.setup.tournament ? "" : `${btn("Your relics", "relic-ledger")}${btn("Opponent relics", "active-curses")}`}${btn("Log", "log")}${btn("Send a Flag", "flag-behaviour")}${btn("Settings", "duel-settings")}${sandbox.setup.destiny ? "" : sandbox.setup.tournament ? `${btn("Restart duel", "sandbox-rematch")}${btn("Back to the bracket", "sandbox-bracket")}${btn("Leave Free Duels", "sandbox-leave")}` : sandbox.setup.modDuel ? `${btn("Restart duel", "sandbox-rematch")}${btn("Leave duel", "sandbox-leave")}` : `${btn("Restart duel", "sandbox-rematch")}${btn("Change setup", "sandbox-setup")}${btn("Leave Free Duels", "sandbox-leave")}`}`,
        ),
      );
      return;
    }
    // Free Duel's Opponent relics: the relics the opponent was given.
    if (a === "active-curses" && !el.dataset.enemyRelic) {
      const ids = (state.run.opponent_relics || []).filter(
        (id) => content.artifacts[id],
      );
      dialog(
        "Opponent relics",
        ids.length
          ? opponentRelicRows(ids)
          : "<p>The opponent has no relics.</p>",
      );
      return;
    }
    if (
      [
        "flag-behaviour",
        "coin-bonuses",
        "confirm-surrender",
        "resume-duel",
      ].includes(a)
    ) {
      // Resume closes the window and lets the CPU go on; the other three do nothing in a Free Duel.
      if (a === "resume-duel") {
        modal.close();
        scheduleAI();
      }
      return;
    }
  }

  // Collector rooms (Ultimate Collector, Draft) and spectators: no relic, curse or coin buttons; no Surrender to watch.
  if (a === "duel-options" && (tagUI?.isCollector || tagUI?.spectating)) {
    dialog(
      "Options",
      duelOptionsMarkup(
        quickSoundSettings(),
        `${btn("Log", "log")}${btn("Settings", "duel-settings")}${btn("Exit", "pause")}${tagUI.spectating ? "" : btn("Surrender", "surrender")}${tagUI.pauseButton?.() || ""}`,
      ),
    );
    return;
  }
  // Options of a solo or Tag duel.
  if (a === "duel-options") {
    dialog(
      "Options",
      duelOptionsMarkup(
        quickSoundSettings(),
        autoplayOption() +
          btn("Relics", "relic-ledger") +
          btn("Log", "log") +
          btn("Coin bonuses", "coin-bonuses") +
          btn("Settings", "duel-settings") +
          btn("Send a Flag", "flag-behaviour") +
          btn("Surrender", "surrender") +
          btn(tagUI ? "Exit" : "Save and quit", "pause", "", "main-action"),
      ),
    );
    return;
  }

  // Settings inside duel Options.
  if (a === "duel-settings") {
    dialog("Settings", duelSettingsMarkup());
    return;
  }
  // Random: a duelist, one of its unlocked loadouts and its highest open Challenge Level (loadouts.js randomDuelist).
  if (a === "random-character") {
    const pick = randomDuelist(state.profile, content, selected);
    if (!pick) return;
    selected = pick.character;
    selectedVariants[selected] = pick.variant;
    copycatTaps = 0;
    effect();
    if (rememberedLevel(state.profile, selected) !== pick.level)
      await command("remember-level", {
        character: selected,
        level: pick.level,
      });
    renderCharacters();
    app
      .querySelector(
        `.character-select-page .roster .portrait[data-character="${selected}"]`,
      )
      ?.scrollIntoView({ block: "nearest" });
    return;
  }
  // Opens the character settings window for the selected duelist.
  if (a === "character-settings") {
    openCharacterSettings(selected);
    return;
  }
  // Opens the card marks editor.
  if (a === "char-marks-edit") {
    const k = el.dataset.charIndex,
      owner = el.closest(".character-settings")?.dataset.charIndex;
    openMarksEditor(
      k === SHARED_MARKS || k.includes("@") ? k : +k,
      owner === undefined ? undefined : +owner,
    );
    return;
  }
  // Clears the duelist's saved card marks.
  if (a === "char-marks-clear") {
    clearSavedMarks(state.settings, el.dataset.charIndex);
    refreshCharacterPanes(+el.closest(".character-settings").dataset.charIndex);
    void saveCharacterSettings();
    return;
  }
  if (["char-packs-add", "char-packs-clear", "char-pack-toggle"].includes(a)) {
    favouritePacksAction(a, el);
    return;
  }
  // Turns the page of the marks editor.
  if (a === "char-marks-page") {
    if (charEditor) {
      charEditor.page += +el.dataset.step;
      fillMarksEditor();
      modal
        .querySelector(".char-marks-body")
        ?.scrollIntoView({ block: "start" });
    }
    return;
  }
  // Leaves the marks editor back to the character settings.
  if (a === "char-marks-back") {
    const i =
        charEditor?.owner ?? Number(String(el.dataset.charIndex).split("@")[0]),
      from = charEditor?.from;
    charEditor = null;
    if (from === "duel") {
      duelSettingsTab = "character";
      dialog("Settings", duelSettingsMarkup());
    } else openCharacterSettings(i);
    return;
  }
  // Switches the tab of the in-duel settings window.
  if (a === "duel-settings-tab") {
    duelSettingsTab = el.dataset.tab;
    const box = el.closest(".duel-settings");
    box.querySelectorAll('[data-do="duel-settings-tab"]').forEach((b) => {
      const active = b === el;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active);
    });
    box
      .querySelectorAll(".duel-set-pane")
      .forEach((pane) => (pane.hidden = pane.dataset.pane !== duelSettingsTab));
    return;
  }

  // Shows the deck of a defeated Ultimate Collector.
  if (a === "defeated-collector-deck") {
    showDefeatedCollector(+el.dataset.index);
    return;
  }
  // Back from a Collector's deck to the Collection list.
  if (a === "collection-collector-back") {
    collectionKind = "cards";
    renderCollection();
    return;
  }
  // Shows a Collector's deck list.
  if (a === "collector-decklist") {
    const leader = collectorLeaders[+el.dataset.index];
    if (leader)
      dialog(
        leader.name,
        Object.entries(leader.deck)
          .map(
            ([zone, ids]) =>
              `<h3>${esc(zone === "extra" ? "Fusion" : zone)}</h3><div class="cardgrid collector-decklist-grid">${ids.map((id) => `<button data-inspect="${id}"><img src="${image(id)}" alt="${esc(card(id)?.name)}"></button>`).join("")}</div>`,
          )
          .join(""),
      );
    return;
  }
  // Coin bonuses in duel Options.
  if (a === "coin-bonuses") {
    await showCoinBonuses();
    return;
  }
  // Shows what a curse does.
  if (a === "curse-info") {
    dialog(
      content.curses[el.dataset.curse]?.[0] || "Curse",
      curseInfoMarkup(
        content,
        el.dataset.curse,
        state.run?.challenge_level,
        +el.dataset.count || 1,
      ),
    );
    return;
  }
  // Opens the Watch CPU duel screen.
  if (a === "cpu") {
    await openCPU();
    return;
  }
  // Opens the Shadow Betting minigame.
  if (a === "duel-bets") {
    if (state.profile.shadow_betting_unlocked) await openDuelBets();
    return;
  }
  // Opens Free Duels once unlocked.
  if (a === "sandbox") {
    if (sandboxUnlocked()) await openSandbox();
    return;
  }
  // Opens the Tag Duel lobby.
  if (a === "tag") {
    await openTag();
    return;
  }
  // Opens the Draft Duel lobby.
  if (a === "draft-pvp") {
    await openCollector(true);
    return;
  }
  // Opens the Ultimate Collector duel lobby; between seasons it only says when the mode comes back.
  if (a === "collector") {
    if (COLLECTOR_SEASON_OPEN) await openCollector();
    else dialog("Ultimate Collector", `<p>${esc(SEASON_CLOSED_TEXT)}</p>`);
    return;
  }
  if (tagUI) {
    // Leaving a room's duel goes through the room's own exit.
    if (a === "pause" || a === "title") {
      await tagUI.action("exit", { dataset: {} });
      return;
    }
    // Surrender asks first: one duel of the best of three in collector rooms, the team's run in Tag.
    if (a === "surrender") {
      dialog(
        tagUI.isCollector
          ? "Surrender this duel?"
          : "Surrender the team’s run?",
        tagUI.isCollector
          ? surrenderMarkup(
              "This concedes the current duel. Your opponent gains one win in the best-of-three match.",
              "close",
            )
          : surrenderMarkup("This ends the current run.", "close"),
      );
      return;
    }
    // Sends the surrender to the room.
    if (a === "confirm-surrender") {
      modal.close();
      await tagUI.session.request("surrender");
      return;
    }
  }
  if (
    busy &&
    ![
      "close",
      "toggle-chain",
      "toggle-autobattle",
      "toggle-autoplay",
      "choose-monster-type",
      "golden-card",
      "relic-pick",
      "relic-pick-reroll",
      "relic-card-select",
      "relic-card",
      "weight-pick",
      "card-pick-type",
      "card-pick-select",
      "card-pick-confirm",
      "name-pick-select",
      "name-pick-confirm",
      "relic-ledger",
      "relic-detail",
      "fusion-info",
      "active-curses",
      "curse-info",
      "pause", // Save and quit works in the middle of an animation too: every answer is already recorded
      "surrender",
      "confirm-surrender",
      "resume-duel",
    ].includes(a)
  )
    return;
  if (
    !silent &&
    !["buy", "close", "select-purchase", "shop-reroll", "sell-relic"].includes(
      a,
    )
  ) {
    if (
      (screen === "shop" && a === "draft") ||
      (screen === "draft" && a === "shop")
    )
      playUISound("window-close");
    else effect(["start", "new", "confirm-new"].includes(a));
  }

  // Starts the guided shop tour.
  if (a === "shop-tour") {
    startShopTour();
    return;
  }
  // Shows a relic the opponent holds: a tap on its icon beside the board. (The curse icons there are "curse-info".)
  if (a === "active-curses") {
    const id = el.dataset.enemyRelic;
    if (id)
      dialog(
        "",
        relicCard(content, id, {
          count: opponentRelicCopies(id),
          status: "Opponent relic",
        }),
      );
    return;
  }

  // Sells an owned relic back to the shop.
  if (a === "sell-relic") {
    const fromShopRelics =
      screen === "shop" && !!el.closest(".relic-ledger,.relic-card");
    if (!fromShopRelics) return;
    // Dec 23c (Discord TalDaBoris: a misclick sold a relic and ruined the run; dev: "Fair will do"): ask first.
    const relic = el.dataset.relic,
      coins = Math.floor((content.artifacts[relic]?.[1] || 0) / 2);
    dialog(
      "Sell this relic?",
      `<p>Sell ${esc(content.artifacts[relic]?.[0] || relic)} for ${coins} coins?</p><div class="difficulty-confirm-actions">${btn("Cancel", el.closest(".relic-ledger") ? "relic-ledger" : "close")}${btn("Sell", "sell-relic-confirm", `data-relic="${esc(relic)}"`, "primary")}</div>`,
    );
    return;
  }
  if (a === "sell-relic-confirm") {
    if (screen !== "shop" || el.disabled) return;
    el.disabled = true; // a double tap sells once
    const result = await command("sell-relic", el.dataset.relic);
    shopSelection.clear();
    renderShop();
    dialog("Run relics", relicLedgerMarkup());
    toast(
      `Sold ${content.artifacts[result.relic]?.[0] || "relic"} for ${result.coins} coins.`,
    );
    return;
  }

  // Rerolls the shop's stock for its price.
  if (a === "shop-reroll") {
    busy = true;
    try {
      const previous = juice.shopArt(app);
      await command("shop-reroll");
      shopSelection.clear();
      renderShop();
      if (!juice.reroll(app, previous)) playRerollSound();
      keeperTalk.say("reroll");
    } finally {
      busy = false;
    }
    return;
  }
  if (a === "shopkeeper-secret") return shopkeeperSecret();
  if (a === "copycat-secret") {
    return copycatSecret();
  }
  // Opens the Gallery.
  if (a === "gallery") {
    go("gallery");
    return;
  }
  // Switches Gallery tab (Audio or Images).
  if (a === "gallery-tab") {
    galleryTab = el.dataset.tab === "images" ? "images" : "audio";
    renderGallery();
    return;
  }
  // Switches the Gallery's sub-tab.
  if (a === "gallery-sub") {
    if (
      GALLERY_SUBTABS[galleryTab].some(([subKey]) => subKey === el.dataset.sub)
    )
      gallerySub[galleryTab] = el.dataset.sub;
    renderGallery();
    return;
  }
  // Plays a Gallery song, or pauses and resumes the one that is chosen.
  if (a === "gallery-music" || a === "gallery-play") {
    const id = el.dataset.track || galleryTrack;
    playGalleryTrack(id, id === galleryTrack && !galleryPaused);
    return;
  }
  // The player bar's Previous and Next.
  if (a === "gallery-step") {
    playGalleryTrack(
      trackBeside(content.soundtrack, galleryTrack, +el.dataset.step),
    );
    return;
  }
  // Plays a Gallery voice line.
  if (a === "gallery-voice") {
    playGalleryVoice(el.dataset.path);
    return;
  }
  // Opens the Gallery image viewer.
  if (a === "gallery-view") {
    openGalleryViewer(+el.dataset.view);
    return;
  }
  // Shows the cards of a shop category.
  if (a === "shop-category") {
    inspectShopCategory(el.dataset.category, el.dataset.label);
    return;
  }

  // Picks the duelist's variant (loadout) on the character screen.
  if (a === "choose-variant") {
    selectedVariants[selected] = +el.dataset.variant;
    renderCharacters();
    return;
  }
  if (a === "roster-filter") {
    applyRosterFilter(el);
    return;
  }
  // Opens the challenge level list.
  if (a === "levels") {
    levelMenu();
    return;
  }
  // Picks the challenge level for the selected duelist.
  if (a === "choose-level") {
    await command("remember-level", {
      character: selected,
      level: +el.dataset.level,
    });
    selectedLevels[selected] = rememberedLevel(state.profile, selected);
    modal.close();
    renderCharacters();
    return;
  }
  // Opens the cheat panel.
  if (a === "cheat-panel") {
    openCheatPanel();
    return;
  }
  // Switches tab inside the cheat panel.
  if (a === "cheat-tab") {
    setCheatTab(el.dataset.tab);
    openCheatPanel();
    return;
  }
  // Filters the relic list of the cheat panel.
  if (a === "cheat-relic-filter") {
    setRelicFilter(el.dataset.filter);
    const grid = modal.querySelector(".cheat-relics");
    if (grid) grid.dataset.filter = el.dataset.filter;
    syncRelicGroups(modal);
    for (const b of modal.querySelectorAll('[data-do="cheat-relic-filter"]'))
      b.classList.toggle("active", b === el);
    return;
  }
  // Cheat panel 1x / 2x / 3x: how many copies Add cards puts in the card pool.
  if (a === "cheat-copies") {
    cheatCopies = +el.dataset.copies || 1;
    for (const b of modal.querySelectorAll('[data-do="cheat-copies"]')) {
      b.classList.toggle("active", b === el);
      b.setAttribute("aria-pressed", b === el);
    }
    return;
  }
  // Cheat panel step buttons: add or take coins or run LP.
  if (a === "cheat-step") {
    const kind = el.dataset.field === "gold" ? "coins" : "run-lp";
    return cheatAct({ kind, amount: +el.dataset.step });
  }
  // Cheat panel Set: coins or run LP become the typed number (sent as the difference; LP at least 1).
  if (a === "cheat-set") {
    const field = el.dataset.field,
      value = Math.max(
        field === "lp" ? 1 : 0,
        Math.floor(
          +modal.querySelector(`.cheat-number[data-field="${field}"]`)?.value ||
            0,
        ),
      ),
      amount = value - cheatRunValue(field);
    if (!amount) return;
    return cheatAct({ kind: field === "gold" ? "coins" : "run-lp", amount });
  }
  // Cheat panel relic tile: adds the relic to the run, or removes it when pressed.
  if (a === "cheat-relic")
    return cheatAct({
      kind:
        el.getAttribute("aria-pressed") === "true"
          ? "relic-remove"
          : "relic-add",
      key: el.dataset.relic,
    });
  // Cheat panel curse tile: adds the curse, or removes it when pressed.
  if (a === "cheat-curse")
    return cheatAct({
      kind:
        el.getAttribute("aria-pressed") === "true"
          ? "curse-remove"
          : "curse-add",
      key: el.dataset.curseKey,
    });
  // Cheat panel duel LP: Damage, Heal or Set for one side.
  if (a === "cheat-lp") {
    const side = +el.dataset.side,
      amount = Math.floor(
        +modal.querySelector(`.cheat-number[data-side="${side}"]`)?.value || 0,
      );
    if (el.dataset.op !== "set" && amount < 1) return toast("Enter an amount.");
    return cheatAct({
      kind: el.dataset.op === "set" ? "set-lp" : el.dataset.op,
      side,
      amount,
    });
  }
  // Cheat panel: a named card to your or the opponent's hand.
  if (a === "cheat-add-hand") {
    const code = cheatCardId(
      modal.querySelector('.cheat-card-name[data-kind="hand"]')?.value,
    );
    if (!code) return toast("Pick a card name from the list.");
    return cheatAct({
      kind: "hand",
      side: +(modal.querySelector(".cheat-hand-side")?.value || 0),
      code,
    });
  }
  // Cheat panel: copies of a named card to your card pool.
  if (a === "cheat-add-cards") {
    const code = cheatCardId(
      modal.querySelector('.cheat-card-name[data-kind="deck"]')?.value,
    );
    if (!code) return toast("Pick a card name from the list.");
    if (await cheatAct({ kind: "pool", side: 0, code, count: cheatCopies }))
      toast(`Added ${cheatCopies}× to your cards.`);
    return;
  }
  // Opens the level choice from the difficulty dialog.
  if (a === "difficulty-level") {
    levelMenu({ start: true });
    return;
  }
  // Chooses Easy mode in the difficulty dialog.
  if (a === "difficulty-easy") {
    confirmEasyRun();
    return;
  }
  // Chooses a special run mode in the difficulty dialog.
  if (a === "difficulty-mode") {
    confirmModeRun(content, el.dataset.mode, { dialog, btn });
    return;
  }
  // Opens the per-opponent music list.
  if (a === "music-roster") {
    opponentMusicMenu();
    return;
  }
  // Opens the per-screen music list.
  if (a === "screen-music-roster") {
    screenMusicMenu();
    return;
  }
  // Opens the track list of one screen.
  if (a === "screen-music") {
    screenMusicMenu(el.dataset.screen);
    return;
  }
  // Picks a track for a screen.
  if (a === "screen-music-pick") {
    return pickScreenMusic(el.dataset.screen, el.dataset.track);
  }
  // Clears the picks of one screen.
  if (a === "screen-music-clear") {
    return pickScreenMusic(el.dataset.screen, null, true);
  }
  // Resets every screen's music to default.
  if (a === "screen-music-reset") {
    state.settings.screenMusic = {};
    await command("settings", state.settings);
    track(screenMusic(), true);
    screenMusicMenu();
    return toast("Every screen plays the game's music again.");
  }
  // Opens the track list of one opponent.
  if (a === "music-opponent") {
    opponentMusicMenu(el.dataset.name);
    return;
  }
  // Opens the track list of the duelist's own duel music.
  if (a === "character-music") {
    characterMusicMenu(+el.dataset.charIndex);
    return;
  }
  // Back from a music list to the character settings.
  if (a === "character-settings-back") {
    openCharacterSettings(+el.dataset.charIndex);
    return;
  }
  // Previews a track.
  if (a === "music-play") {
    musicPreview = musicPreview === el.dataset.track ? null : el.dataset.track;
    track(screenMusic());
    markPlaying(modal, musicPreview);
    return;
  }
  // Saves the track pick.
  if (a === "music-pick") {
    return pickMusic(el.dataset.kind, el.dataset.key, el.dataset.track);
  }
  // "For all" sets the track for every opponent (each can still be changed afterwards); Reset clears every opponent pick.
  if (a === "music-all") {
    const all = {};
    for (const opponent of musicOpponents())
      all[opponent.name] = el.dataset.track;
    state.settings.opponentMusic = all;
    await command("settings", state.settings);
    opponentMusicMenu();
    return toast("Track set for every opponent.");
  }
  // Clears every opponent's music pick.
  if (a === "music-reset") {
    state.settings.opponentMusic = {};
    await command("settings", state.settings);
    opponentMusicMenu();
    return toast("Every opponent plays their own track again.");
  }
  // A discovered fused relic named on a material's window opens its own card (with its materials) over that window, and its
  // Back returns there (user, 2026-12-15). Unknown recipes have no button, and the id is checked against the discoveries.
  if (a === "fusion-info") {
    const id = el.dataset.relic;
    if (
      !content.artifacts[id] ||
      !(state.profile?.fused_relics || []).includes(id)
    )
      return;
    const previous = modal.open
      ? {
          nodes: [...modal.childNodes],
          scroll: modal.scrollTop,
          focus: document.activeElement,
          parent: inspectParent,
        }
      : null;
    dialog("", relicInfoMarkup(id));
    inspectParent = previous;
    const close =
      previous && modal.querySelector('.modal-head [data-do="close"]');
    if (close) close.textContent = "Back";
    return;
  }
  // The difficulty dialog's level badge: the chosen level is remembered and the run starts on it at Normal (user, 2026-11-27).
  if (a === "choose-level-start") {
    await command("remember-level", {
      character: selected,
      level: +el.dataset.level,
    });
    selectedLevels[selected] = rememberedLevel(state.profile, selected);
    renderCharacters();
    newRunEasy = false;
    newRunMode = "";
    return showRunSlots(true);
  }

  // Opens a tutorial picture full size.
  if (a === "tutorial-image") {
    dialog(
      el.dataset.label,
      `<img class="tutorial-enlarged" src="assets/${esc(el.dataset.src)}" alt="${esc(el.dataset.label)}">`,
    );
    return;
  }
  // Opens the How to Play pages.
  if (a === "tutorial") {
    tutorialReturn = screen;
    go("tutorial");
    return;
  }
  if (a === "credits") {
    dialog("Credits", CREDITS_HTML);
    return;
  }
  // Goes to a tutorial page.
  if (a === "tutorial-page") {
    tutorialPage = +el.dataset.index;
    renderTutorial();
    return;
  }
  // Leaves the tutorial pages.
  if (a === "tutorial-back") {
    go(tutorialReturn);
    if (screen === "duel") scheduleAI();
    return;
  }
  // The Duel screen's Auto button: the player takes over, or the CPU plays on.
  if (a === "toggle-autobattle") {
    autobattlePaused = !autobattlePaused;
    refreshAutobattle();
    return;
  }
  // Autoplay in duel Options: turns Autobattle and its Auto button on the Duel screen on or off, for later Duels too.
  if (a === "toggle-autoplay") {
    state.settings.autobattle = !state.settings.autobattle;
    autobattlePaused = false;
    modal.close();
    refreshAutobattle();
    await command("settings", state.settings);
    return;
  }
  // Cycles the chain mode always, sometimes, never (button in the duel).
  if (a === "toggle-chain") {
    heldChainPrompt = null;
    chainMode = { always: "never", never: "sometimes", sometimes: "always" }[
      chainMode
    ];
    refreshChainToggle();
    if (!busy) {
      renderDuel();
      scheduleAI();
    }
    return;
  }
  // Closes the open window.
  if (a === "close") {
    closeDialog();
    return;
  }
  if (a === "restart-run-confirm") {
    closeDialog();
    if (canRestartRun())
      void restartRun().catch((error) => toast(error.message));
    return;
  }
  // Steps the title screen's menu carousel (title hotkeys and the controller).
  if (a === "menu-prev" || a === "menu-next") {
    titleMotion?.step(a === "menu-next" ? 1 : -1);
    return;
  }

  // Opens the list of saved runs to resume.
  if (a === "continue") return showRunSlots();

  // A shadow relic can complete a fusion set; play its reveal here, since the shop's own check skips while this action is busy (2026-11-05).
  if (a === "cursed-choose") {
    await command("cursed-choose", el.dataset.relic);
    go("shop");
    await showRelicFusions();
    return;
  }

  // Rerolls the shadow relic offer.
  if (a === "cursed-reroll") {
    await command("cursed-reroll");
    render();
    return;
  }

  // Skips the shadow relic offer.
  if (a === "cursed-skip") {
    await command("cursed-skip");
    go("shop");
    return;
  }

  // Resumes the run in a save slot.
  if (a === "load-slot") {
    await command("select-slot", Number(el.dataset.slot));
    modal.close();
    if (state.run.stage === "duel") return startDuel(true);
    go(
      ["complete", "gameover"].includes(state.run.stage)
        ? "ending"
        : state.run.stage,
    );
    return;
  }

  // Dismisses the old-Windows-launcher notice.
  if (a === "launcher-later") {
    launcherNoticeClosed = true;
    app.querySelector(".launcher-notice")?.remove();
    return;
  }
  // Copies the installer link for the old Windows launcher.
  if (a === "launcher-copy") {
    const box = app.querySelector(".launcher-notice"),
      status = box?.querySelector(".launcher-status"),
      link = box?.querySelector(".launcher-link");
    let copied = false;
    try {
      await navigator.clipboard.writeText(WINDOWS_SETUP_URL);
      copied = true;
    } catch {}
    if (!copied && link) {
      link.focus();
      link.select();
    }
    if (status)
      status.textContent = copied
        ? tr("Link copied. Paste it into your browser's address bar.")
        : tr("Press Ctrl+C to copy the selected link.");
    return;
  }
  // Quit button.
  if (a === "close-game") {
    closeGame();
    return;
  }
  // Opens the patch notes window.
  if (a === "patch-notes") {
    void openPatchNotes(dialog);
    return;
  }
  // Opens the mod manager.
  if (a === "mods") {
    void openModManager({ dialog, toast, close: () => modal.close() });
    return;
  }
  if (typeof a === "string" && a.startsWith("mod-page:")) {
    const [, pageId, ...parts] = a.split(":");
    try {
      openPage(pageId, parts.join(":"));
      go("mod-page");
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (isModMenuAction(a)) {
    openModMenu(a.slice(9));
    return;
  }
  // Starts the post-win champion duel.
  if (a === "champion") {
    await command("champion");
    if (fixedDeck(state.run, character()))
      return startDuel(false, state.run.routes?.[0] ?? 0);
    go("draft");
    return;
  }
  // Starts the next loop (harder repeat) after a win.
  if (a === "next-loop") {
    if (el.disabled) return;
    el.disabled = true;
    try {
      await command("next-loop");
    } finally {
      el.disabled = false;
      if (state.run?.stage === "shop") go("shop");
    }
    return;
  }

  // Plays a saved duel replay.
  if (a === "watch-replay") {
    if (el.dataset.replay) await watchReplay(el.dataset.replay);
    return;
  }
  if (a === "share-replay") {
    await shareReplay(el.dataset.replay);
    return;
  }
  if (a === "open-replay-file") {
    pickReplayFile();
    return;
  }
  // Switches the run history between its runs list and records view.
  if (a === "history-view") {
    historyView = el.dataset.view === "records" ? "records" : "runs";
    renderRunHistory();
    return;
  }
  // Switches the relic tab of the Collection.
  if (a === "relic-tab") {
    relicTab = el.dataset.tab;
    renderCollection();
    return;
  }
  if (a === "collection-deck") {
    await savedCollectionDecks();
    collectionDeckEditor = openCollectionDeckEditor({
      root: app,
      content: collectionEditor,
      inspect,
      key: el.dataset.key,
      onBack: () => {
        closeCollectionDeckEditor();
        renderCollection();
      },
      onExit: () => {
        closeCollectionDeckEditor();
        go("title");
      },
    });
    return;
  }
  if (a === "collection-deck-delete") {
    confirmDeleteCollectionDeck(
      await savedCollectionDecks(),
      el.dataset.key,
      renderCollection,
      () => dialog("My decks", "<p>Storage is full or unavailable.</p>"),
    );
    return;
  }
  // Switches the Collection tab.
  if (a === "collection-kind") {
    collectionKind = el.dataset.kind;
    renderCollection();
    return;
  }
  // Switches the Statistics tab.
  if (a === "stats-kind") {
    statsKind = el.dataset.kind;
    cpuStatsOpponent = characterStatsCpu = characterStatsPick = null;
    renderStats();
    return;
  }
  // Applies the Collection search text.
  if (a === "collection-search") {
    collectionQuery = document.querySelector("#collection-search").value;
    renderCollection();
    return;
  }
  // Opens a Collection entry (card, relic or pack).
  if (a === "collection-item") {
    const id = el.dataset.id;
    if (id.startsWith("deck:")) {
      const deck = content.preconstructedDecks.find(
        (x) => x.id === id.slice(5),
      );
      dialog(
        deck.name,
        `<p>${deck.cards.length} cards · Released ${esc(deck.date)}</p><div class="cardgrid">${deck.cards.map((cid) => cardButton(cid, `data-inspect="${cid}"`)).join("")}</div>`,
      );
    } else if (collectionKind === "packs") {
      inspectPack(id, collectionPackCards);
    } else dialog("", relicInfoMarkup(id));
    return;
  }
  // Opens a relic's info window.
  if (a === "stats-relic") {
    const id = el.dataset.relic;
    if (content.artifacts[id]) dialog("", relicInfoMarkup(id));
    return;
  }

  // Starts the new-run flow (slot choice).
  if (a === "new") return newRun();
  // Stores the Easy/mode choice and opens the save slot list.
  if (a === "difficulty") {
    newRunEasy = el.dataset.easy === "1";
    newRunMode = el.dataset.mode || "";
    return showRunSlots(true);
  }
  // Starts a new run with the same duelist, loadout and mode: one level higher, or as it was after a lost run.
  if (a === "next-level-run")
    return askSameDuelistRun(state.run, +el.dataset.level);
  if (a === "run-again")
    return askSameDuelistRun(state.run, state.run.challenge_level || 0);

  // Picks the save slot for a new run (asks before overwriting).
  if (a === "new-slot") {
    const slot = Number(el.dataset.slot);
    if (state.slots.find((entry) => entry.slot === slot)?.occupied) {
      dialog(
        "Replace saved run?",
        `<p>Replace the run in slot ${slot}? Your other slots will be kept.</p>${btn("Replace this run", "confirm-new", `data-slot="${slot}"`, "primary")}`,
      );
      return;
    }
    return beginNew(slot);
  }

  // Confirms overwriting a slot with a new run.
  if (a === "confirm-new") return beginNew(Number(el.dataset.slot), true);

  // Opens the draft pack at the tapped index with its reveal.
  if (a === "reveal-pack") {
    openDraftPack(+el.dataset.index, true);
    return;
  }
  // Opens the draft pack at the tapped index without the reveal.
  if (a === "next-pack") {
    openDraftPack(+el.dataset.index, false);
    return;
  }

  // Language picker (title screen flag): native names are never translated; the screen redraws in the new language.
  if (a === "language") {
    dialog("Language", languageListMarkup());
    return;
  }
  // Applies the chosen language.
  if (a === "set-language") {
    modal.close();
    await setLanguage(el.dataset.lang).catch((error) => toast(error.message));
    resetLocalizedCards();
    render();
    return;
  }
  // The deck editor asks before Deselect all empties the deck.
  if (a === "deselect-all" && screen === "draft") {
    dialog(
      "Deselect all?",
      `<p>Take every card out of your deck?</p>${btn("Deselect all", "deselect-all-confirm", "", "primary")}`,
    );
    return;
  }
  // Empties the deck (backend 'deselect-all') once waiting taps are sent; from the question, closes it first.
  if (a === "deselect-all" || a === "deselect-all-confirm") {
    if (a === "deselect-all-confirm") modal.close();
    flushDraftTap();
    await command("deselect-all");
    updateDraft();
    return;
  }

  // Auto-builds the deck.
  if (a === "auto") {
    flushDraftTap();
    await command("auto");
    updateDraft();
    return;
  }
  // Saved decks (deck-slots.js): taps still waiting reach the deck before a slot is saved or loaded.
  if (a === "deck-slots" && screen === "draft") {
    await settleDeckTaps();
    if (screen === "draft") dialog("Saved decks", deckSlotsWindow());
    return;
  }
  // Save in the Saved decks window (deck-slots.js); Save over (deck-slot-overwrite) after the question.
  if (a === "deck-slot-save" || a === "deck-slot-overwrite") {
    const slotIndex = +el.dataset.slot;
    await settleDeckTaps();
    const run = state.run;
    if (!run || screen !== "draft") return;
    // A slot that holds a deck asks first.
    if (a === "deck-slot-save" && deckSlots(run)[slotIndex]) {
      dialog(
        `Save over Deck ${slotIndex + 1}?`,
        saveOverMarkup(slotIndex, deckSlotButton),
      );
      return;
    }
    await command(
      "deck-slots",
      withSlot(run, slotIndex, slotFromDeck(run.pool, run.selected)),
    );
    dialog("Saved decks", deckSlotsWindow());
    toast(`Deck ${slotIndex + 1} saved.`);
    return;
  }
  // Loads a saved deck from a slot.
  if (a === "deck-slot-load") {
    const slotIndex = +el.dataset.slot;
    await settleDeckTaps();
    const run = state.run,
      slot = run && deckSlots(run)[slotIndex];
    if (!slot || screen !== "draft") return;
    await command("deck-load", deckFromSlot(run.pool, slot));
    modal.close();
    renderDraft();
    playUISound("deck-select");
    toast(`Deck ${slotIndex + 1} loaded.`);
    return;
  }
  // Auto-fill (user, 2026-11-23): below the minimum the grey count arrow previews the strongest legal cards that bring the
  // Main Deck up to it (campaign.fill_picks); "Add these" adds them, keeping every card already chosen.
  if (a === "deck-fill" && screen === "draft") {
    flushDraftTap();
    const run = state.run,
      picks = await command("fill-preview");
    if (!Array.isArray(picks) || !picks.length) {
      toast("No other card in your collection fits this deck.");
      return;
    }
    deckFillPicks = picks;
    const count = picks.length;
    dialog(
      count === 1
        ? "Your deck needs 1 more card"
        : `Your deck needs ${count} more cards`,
      `<p>These are the strongest cards in your collection that fit. You can still swap any of them afterwards.</p><div class="deck-fill-cards">${picks.map((i) => `<button type="button" data-inspect="${run.pool[i]}" aria-label="${esc(card(run.pool[i]).name)}"><img src="${image(run.pool[i])}" alt="" decoding="async"></button>`).join("")}</div><div class="deck-fill-actions">${btn("Keep building", "close")}${btn(count === 1 ? "Add this card" : `Add these ${count}`, "deck-fill-confirm", "", "primary")}</div>`,
      false,
    );
    return;
  }
  // Fills the deck up to its minimum size.
  if (a === "deck-fill-confirm") {
    const picks = deckFillPicks;
    deckFillPicks = null;
    closeDialog();
    if (picks?.length) {
      try {
        await command("toggle", picks);
      } finally {
        updateDraft();
      }
    }
    return;
  }

  // Tapping an unknown portrait asks first; only the tick on it spends the cost.
  if (a === "reveal-opponent") {
    const id = +el.dataset.opponent;
    if (!el.dataset.confirmed) {
      askReveal(id, (opponent) =>
        redrawTile(opponent, encounterPortrait(content, state.run, opponent)),
      );
      return;
    }
    if (!acceptReveal()) return;
    busy = true;
    try {
      await playPortraitReveal({
        before: document.querySelector(
          `[data-encounter="${id}"] .encounter-hero`,
        ),
        update: async () => {
          await command("reveal-opponent", id);
          renderRoutes();
        },
        after: () =>
          document.querySelector(`[data-encounter="${id}"] .encounter-hero`),
        active: () => screen === "routes",
      });
    } finally {
      busy = false;
    }
    return;
  }

  // Rerolls the boss encounter for its price.
  if (a === "boss-reroll") {
    busy = true;
    try {
      await command("boss-reroll");
      renderRoutes();
    } catch (error) {
      busy = false;
      throw error;
    }
    return;
  }

  // Starts the duel on the chosen route.
  if (a === "start") {
    if (
      hasRouteChooseHooks() &&
      screen === "routes" &&
      !(await routeChooseAllowed(+el.dataset.opponent))
    )
      return;
    return startDuel(false, +el.dataset.opponent);
  }

  // Shows the deck while on the route screen.
  if (a === "peek-deck") {
    const cards = await command("peek-deck", +el.dataset.opponent);
    dialog(
      "Opponent deck",
      `<div class="cardgrid opponent-deck-grid">${cards.map((id) => cardButton(id, `data-inspect="${id}"`)).join("")}</div>`,
    );
    return;
  }

  // Opens the pack inspection window.
  if (a === "inspect-pack") {
    inspectPack(el.dataset.pack);
    return;
  }
  // An opponent's guaranteed shop relic (user, 2026-11-26): its art and effect.
  if (a === "route-relic") {
    const id = el.dataset.relic,
      relic = content.artifacts[id];
    if (relic) dialog(relic[0], routeRelicDetail(id));
    return;
  }
  // Shows the details of an owned relic.
  if (a === "relic-detail") {
    dialog(
      "Run relics",
      relicLedgerMarkup(null, screen === "shop", el.dataset.relic),
    );
    modal
      .querySelector('.relic-icon-grid [aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
    return;
  }

  // Shows information on a shop item.
  if (a === "item-info") {
    const x = state.run.shop[+el.dataset.index];
    if (x.kind === "single") {
      inspect(x.id);
      return;
    }
    if (x.kind === "mod") {
      dialog(
        x.name || "Item",
        `${modShopInfo(x)}<p>${payCost(state.run, x.price)} ${lpPay(state.run) ? "LP" : "coins"}</p>`,
      );
      return;
    }
    if (x.kind === "pack") {
      inspectPack(x.id);
      return;
    }
    if (x.kind === "deck") {
      dialog(
        x.name,
        `<p>${payCost(state.run, x.price)} ${lpPay(state.run) ? "LP" : "coins"}. Adds these ${x.cards.length} cards to your collection. Your equipped deck stays the same.</p><div class="cardgrid">${x.cards.map((id) => cardButton(id, `data-inspect="${id}"`)).join("")}</div>`,
      );
      return;
    }
    dialog(
      "",
      relicCard(content, x.id, {
        price: x.sold ? "" : priceMarkup(state.run, x.price),
      }),
    );
    return;
  }

  // X-Ray Glasses: shows the exact cards of a shop pack before it is bought (src/shop/xray-glasses.js).
  if (a === "xray-pack") {
    const index = +el.dataset.index,
      ids = await command("xray-pack", index);
    // A Random Pack's cards are new: their pictures are drawn before the window shows them (Sigma, Discord Dec 26).
    await drawRandomCards(ids.filter(isRandomId));
    dialog(
      `X-Ray · ${packInfo(state.run.shop[index].id)?.name || "Pack"}`,
      xrayContents(ids, cardButton),
    );
    return;
  }

  // Selects a shop item to buy (tap again to confirm).
  if (a === "select-purchase") {
    const i = +el.dataset.index;
    const stock = state.run.shop[i];
    if (
      stock &&
      !shopSelection.has(i) &&
      (restockLocked(state.run, stock) ||
        (restockOne(state.run) &&
          [...shopSelection].some((j) => !state.run.shop[j]?.greed) &&
          !stock.greed))
    ) {
      playUISound("count-coins");
      return toast(
        "Cursed Restock: you can only buy 1 item from each shop stock.",
      );
    }
    if (
      !stock ||
      stock.sold ||
      ((character().copycat || character().engine_deck) &&
        stock.kind !== "artifact")
    )
      return;
    if (shopSelection.has(i)) shopSelection.delete(i);
    else {
      const total =
        [...shopSelection].reduce(
          (total, j) => total + state.run.shop[j].price,
          0,
        ) + state.run.shop[i].price;
      if (!canPay(state.run, total)) {
        playUISound("count-coins");
        return toast(
          lpPay(state.run)
            ? "Not enough LP (Blood Toll keeps you at 1 or more)"
            : "Not enough gold",
        );
      }
      shopSelection.add(i);
    }
    playUISound("shop-select");
    if (!syncShopSelection()) renderShop();
    return;
  }

  // Endless runs (ExFlow, Discord 2026-11-27): one tap selects every card and pack you can afford, in shop order, and buys them.
  // Discord Dec 11 (Qetali): "doesn't buy structure decks", so the shop's decks count too (relics and mod specials do not).
  if (a === "buy-all-stock") {
    const run = state.run;
    if (
      !(run?.loop > 0) ||
      restockOne(run) ||
      character().copycat ||
      character().engine_deck
    )
      return;
    shopSelection.clear();
    let total = 0;
    run.shop.forEach((x, i) => {
      if (!x || x.sold || !["single", "pack", "deck"].includes(x.kind)) return;
      if (canPay(run, total + x.price)) {
        total += x.price;
        shopSelection.add(i);
      }
    });
    if (!shopSelection.size) {
      playUISound("count-coins");
      renderShop();
      return toast(
        lpPay(run)
          ? "Not enough LP (Blood Toll keeps you at 1 or more)"
          : "Not enough gold",
      );
    }
    return action("buy-selected", el);
  }
  // Buy: every selected shop item in one 'buy-many' command, then the purchase effects, fusion reveals, pack openings
  // and the new cards.
  if (a === "buy-selected" || a === "confirm-deck-purchase") {
    if (!shopSelection.size) return;
    modal.close();
    busy = true;
    try {
      const bought = [...shopSelection],
        items = bought.map((i) => ({
          ...state.run.shop[i],
          ultra: isShopUltra(state.run.shop[i], content.cards),
        }));
      const ownedBefore = new Set(state.run.pool || []),
        results = await command("buy-many", bought);
      shopSelection.clear();
      paidSafely(
        () => packSound("purchase"),
        renderShop,
        () =>
          juice.buy(
            bought.map((i) =>
              app
                .querySelector(`[data-shop-item="${i}"]`)
                ?.closest(".shop-product"),
            ),
            app.querySelector(".shop-balance"),
            items.map((x) => x.price),
          ),
      );
      await showRelicFusions();
      await offerGoldenCards();
      const packResults = results.filter((x) => x.kind === "pack");
      if (packResults.length)
        await new Promise((resolve) => {
          try {
            presentPacks(packResults, resolve, ownedBefore);
          } catch (error) {
            console.warn(error);
            resolve();
          }
        });
      showPurchaseNotices();
      flyBoughtCards(bought.filter((_, at) => items[at].kind !== "artifact"));
      await notices();
      paidSafely(() => keeperTalk.say(keeperTalk.purchaseLine(items)));
      offerGoldenCards();
    } finally {
      busy = false;
    }
    return;
  }

  // Buys one shop item and shows the result (pull animation for rare cards).
  if (a === "buy") {
    const index = +el.dataset.index,
      x = state.run.shop[index],
      ultra = isShopUltra(x, content.cards),
      pulled = await command("buy", index);
    purchaseCoins();
    renderShop();
    juice.buy(
      [
        app
          .querySelector(`[data-shop-item="${index}"]`)
          ?.closest(".shop-product"),
      ],
      app.querySelector(".shop-balance"),
      [x.price],
    );
    if (x.kind === "pack" && pulled?.length)
      dialog(
        "Your pack pulls",
        `${purchaseNotices()}<div class="cardgrid">${pulled.map((id) => cardButton(id, `data-inspect="${id}"`)).join("")}</div>`,
      );
    else showPurchaseNotices();
    if (x.kind !== "artifact") flyBoughtCards([index]);
    await notices();
    keeperTalk.say(keeperTalk.purchaseLine([{ ...x, ultra }]));
    return;
  }

  // Confirms importing a progress file.
  if (a === "import-profile-confirm") {
    const text = pendingDesktopProfile;
    if (!text) return;
    pendingDesktopProfile = null;
    const result = await command("import-profile", text);
    closeDialog();
    renderSettings();
    toast(
      `Progress imported: ${result.unlocksAdded} new unlocks, ${result.historyAdded} new history entries.`,
    );
    return;
  }

  if (a === "device-secret") return;
  /* Watch CPU duel is open from the start (user, 2026-12-11), so the 10-tap unlock is gone */ if (
    a === "global-stats-retry"
  ) {
    renderGlobalStats();
    return;
  }
  // Switches the device statistics tab.
  if (a === "device-stats-tab") {
    deviceStatsTab = el.dataset.tab;
    renderPersonalStats();
    return;
  }
  // Switches the Settings pane.
  if (a === "settings-tab") {
    settingsTab = el.dataset.tab;
    renderSettings();
    return;
  }
  // Dec 23c (Discord WhiteTetsu, dev promise): Reset to Default asks first and names what it changes, then puts back
  // only that tab's settings.
  if (a === "settings-reset") {
    const names = changedSettingNames(app.querySelector(".settings-pane"));
    dialog(
      "Reset to default?",
      `<p>Put the settings on this tab back to their defaults? Your other settings stay as they are.</p><ul class="reset-names">${names.map((name) => `<li>${esc(name)}</li>`).join("")}</ul><div class="difficulty-confirm-actions">${btn("Cancel", "close")}${btn("Reset", "settings-reset-confirm", `data-tab="${el.dataset.tab}"`, "primary")}</div>`,
    );
    return;
  }
  if (a === "settings-reset-confirm") {
    closeDialog();
    await resetSettingsTab(el.dataset.tab);
    toast("Settings reset to default.", { replace: true });
    return;
  }
  // The small button on a changed row.
  if (a === "setting-default") {
    resetSettingRow(el.closest(".set-row"), settingDefaults());
    return;
  }
  // The speaker beside a volume line.
  if (a === "mute-line") {
    const { line } = el.dataset;
    await setLineMuted(line, !lineMuted(state.settings, line));
    return;
  }
  if (a === "text-size") {
    await chooseTextSize(Number(el.dataset.step));
    return;
  }
  // Everything, Calm or Off in Settings › Effects.
  if (a === "effect-preset") {
    await chooseEffectPreset(el.dataset.preset);
    return;
  }
  if (a.startsWith("hotkey-") && hotkeyAction(a, el, hotkeyHost())) return;
  // Shows the win/loss text of a statistics pill as a toast.
  if (a === "stats-wl") {
    toast(el.dataset.wl, { replace: true });
    return;
  }
  // Retries loading duelist statistics.
  if (a === "character-stats-retry") {
    renderCharacterStats();
    return;
  }
  // Retries loading CPU opponent statistics.
  if (a === "cpu-stats-retry") {
    cpuStatsCache.clear();
    renderStats();
    return;
  }
  // Switches duelist statistics to the vs CPU view.
  if (a === "character-stats-cpu") {
    characterStatsCpu = characterStatsPick = Number(el.dataset.duelist);
    renderCharacterStats();
    return;
  }
  // Opens one duelist's statistics.
  if (a === "character-stats-pick") {
    characterStatsPick = Number(el.dataset.duelist);
    openCharacterStats(characterStatsPick);
    return;
  }
  // Closes the duelist statistics detail.
  if (a === "character-stats-close") {
    characterStatsPick = null;
    renderCharacterStats();
    return;
  }
  // Changes the duelist statistics sort order.
  if (a === "character-stats-sort") {
    characterListSort = el.dataset.sort;
    renderCharacterStats();
    return;
  }
  // Back from one duelist's statistics to the list.
  if (a === "character-stats-back") {
    characterStatsCpu = null;
    renderCharacterStats();
    return;
  }
  // Switches the opponent tier shown in a duelist's CPU statistics.
  if (a === "character-cpu-tier") {
    cpuStatsTier = el.dataset.tier;
    renderCharacterStats();
    return;
  }
  // Opens one opponent's statistics.
  if (a === "cpu-stats-opponent") {
    cpuStatsOpponent = Number(el.dataset.opponent);
    openCpuOpponent(cpuStatsOpponent);
    return;
  }
  // Changes the CPU statistics sort order.
  if (a === "cpu-stats-sort") {
    cpuListSort = el.dataset.sort;
    renderCpuStats();
    return;
  }
  // Switches the opponent tier of the CPU statistics.
  if (a === "cpu-stats-tier") {
    cpuStatsTier = el.dataset.tier;
    renderCpuStats();
    return;
  }
  // Back from one opponent's statistics to the list.
  if (a === "cpu-stats-back") {
    cpuStatsOpponent = null;
    renderCpuStats();
    return;
  }

  // Resetting all progress: one window whose delete button works only when held (user, 2026-12-25, UI ideas 90.3). It says that
  // the device is unlinked too (storage.reset_progress; pending input 2026-12-27, item 58).
  if (a === "reset-progress") {
    dialog(
      "Delete all progress?",
      `<p>Your run, achievements and all unlocks will be erased.</p><p>This permanently deletes all progress. You will start again with Yugi and Kaiba.</p><p>If this device is linked to others (Link devices), it is unlinked too. The other devices keep their progress.</p><div class="reset-progress-actions">${btn("Keep my progress", "close", "", "primary")}${holdButton("Hold to delete everything", "reset-progress-final", RESET_HOLD_MS)}</div>`,
    );
    return;
  }

  // The button was held: wipes the profile.
  if (a === "reset-progress-final") {
    clearTimeout(aiTimer);
    if (engine) {
      engine.destroy();
      engine = null;
      snapshot = null;
    }
    await command("reset-progress");
    modal.close();
    go("title");
    return;
  }

  // In Tag the teammate may have chosen the team's Type first: nothing is left to send, the window just closes.
  if (a === "choose-monster-type") {
    if (tagUI) {
      if (typeChoicePending(state.run))
        await tagUI.session.request(a, el.dataset.type);
    } else await command(a, el.dataset.type);
    modal.close();
    render();
    return;
  }

  // Shows what one of the run's relics does, under the strip of the Relic Picker.
  if (a === "owned-relic") {
    showOwnedRelic(el, content);
    return;
  }
  // Takes one of the relics offered by a relic picker.
  if (a === "relic-pick") {
    await choiceCommand(a, el.dataset.relic);
    finishRelicChoice();
    return;
  }
  // Takes the relic chosen from the weighted picker.
  if (a === "weight-pick") {
    await choiceCommand(a, +el.dataset.face);
    finishRelicChoice();
    return;
  }
  // Rerolls a relic picker's offer.
  if (a === "relic-pick-reroll") {
    await choiceCommand(a);
    if (state.run.relic_offer) showRelicChoice(state.run);
    else finishRelicChoice();
    return;
  }
  // Changes the type filter of the card-picking window.
  if (a === "card-pick-type") {
    cardPick.type = el.dataset.type;
    refreshCardPick();
    return;
  }
  // Selects a card in the card-picking window.
  if (a === "card-pick-select") {
    cardPick.selected = +el.dataset.code;
    showPickedCard();
    return;
  }
  // Confirms the picked card.
  if (a === "card-pick-confirm") {
    if (!cardPick.selected) return;
    await choiceCommand("card-pick", cardPick.selected);
    cardPick.q = "";
    finishRelicChoice();
    return;
  }
  // Selects an archetype/name in its picking window.
  if (a === "name-pick-select") {
    namePick.selected = +el.dataset.setcode;
    refreshNamePick();
    return;
  }
  // Confirms the picked archetype/name.
  if (a === "name-pick-confirm") {
    if (namePick.selected == null) return;
    await choiceCommand("name-change", namePick.selected);
    namePick.q = "";
    finishRelicChoice();
    return;
  }

  // Copy this relic in the Copycat Mirror window (askCopycat); a Tag run sends it to the room.
  if (a === "copycat-pick") {
    const value = { kind: "copycat_mirror", relic: el.dataset.relic };
    if (tagUI) await tagUI.session.request("relic-card", value);
    else await command("relic-card", value);
    delete modal.dataset.goldenRequired;
    modal.close();
    render();
    return;
  }
  if (a === "relic-card-select") {
    const c = card(+el.dataset.code),
      b = modal.querySelector('[data-do="relic-card"]'),
      text = modal.querySelector(".card-pick-text");
    if (!c || !b) return;
    for (const x of modal.querySelectorAll('[data-do="relic-card-select"]'))
      x.classList.toggle("selected", x === el);
    b.dataset.code = c.id;
    b.disabled = false;
    b.textContent = b.dataset.label || `Choose ${c.name}`;
    // Reprint Order's window is laid out like the Card Picker, so its chosen card is drawn the same way (art beside text).
    if (text && modal.querySelector(".reprint-pick")) {
      text.innerHTML = cardPickChosen(c, {
        image,
        facts: pickedFacts(c),
        text: displayCardText(c.desc),
      });
      text.scrollTop = 0;
    } else if (text)
      text.innerHTML = `${cardFacts(c)}<p class="card-text">${esc(displayCardText(c.desc))}</p>${addedArchetypeLines(c)}`;
    return;
  }
  // Sends the card the player picked for a relic's card choice (to the Tag room or the backend).
  if (a === "relic-card") {
    if (!el.dataset.code) return;
    const value = { kind: el.dataset.kind, card: +el.dataset.code };
    let reprinted = null;
    // Dec 25 (Discord): the window has no Close button, so a refused pick closed nothing and the game stayed locked
    // until a restart. A refusal now shows its reason and the window closes all the same.
    try {
      if (tagUI) await tagUI.session.request("relic-card", value);
      else reprinted = await command("relic-card", value);
    } catch (error) {
      refusedCardChoice = cardChoiceKey(pendingCardChoice(state.run, card));
      toast(error?.message || String(error));
    } finally {
      delete modal.dataset.goldenRequired;
      modal.close();
      render();
    }
    // Reprint Order: the card's old and new effect, with its new picture once drawn.
    if (value.kind === REPRINT_KIND && reprinted?.id) {
      await drawRandomCards([reprinted.id]).catch(() => {});
      dialog(
        content.artifacts.reprint_order?.[0] || "Reprint Order",
        reprintResultMarkup(reprinted, card(reprinted.id), {
          btn,
          esc,
          image,
          facts: cardFacts,
        }),
      );
    }
    return;
  }
  // Picks the card that becomes golden.
  if (a === "golden-card") {
    if (tagUI) await tagUI.session.request("golden-card", +el.dataset.code);
    else await command("golden-card", +el.dataset.code);
    delete modal.dataset.goldenRequired;
    modal.classList.remove("golden-choice-modal");
    modal.close();
    return;
  }

  // Uploads saved replays to the replay server.
  // Watch replays in Settings: the Collection's list of kept duels.
  if (a === "replays-open") {
    collectionKind = "replays";
    go("collection");
    return;
  }
  if (a === "upload-replays") {
    const button = document.querySelector('[data-do="upload-replays"]'),
      status = document.querySelector("#replay-status");
    button.disabled = true;
    try {
      if (engine) await saveRecording(engine);
      await uploadReplays((text) => {
        status.textContent = text;
      });
    } catch (e) {
      status.textContent = e.message;
    } finally {
      button.disabled = false;
    }
    return;
  }

  // Opens the device link window.
  if (a === "device-sync-open") {
    await showDeviceSync();
    return;
  }

  // Shows the cloud save code.
  if (a === "cloud-code-show") {
    showCloudCode("Your cloud save code:");
    return;
  }

  // Copy code and Save as file in the cloud save code window.
  if (a === "cloud-copy-code" || a === "cloud-save-code-file") {
    // Settings has its own status line beside its Copy code button (codes hidden on screen, 2026-12-23).
    const code = deviceBackup.status().code,
      place = modal.open ? modal : app,
      say = (text) => {
        const status = place.querySelector(".cloud-code-status");
        if (status) status.textContent = text;
      };
    if (!code) return;
    try {
      if (a === "cloud-copy-code") {
        const { copied, text } = await copyCloudCode(code);
        say(text);
        // A device that refuses to copy shows the code, so it can be written down.
        if (!copied)
          place
            .querySelector('.secret-code-toggle[aria-pressed="false"]')
            ?.click();
      } else say(await saveCloudCode(code));
    } catch (error) {
      say(error.message);
    }
    // Also after a failure: nobody stays locked in the window.
    place.querySelector("[data-cloud-done]")?.removeAttribute("disabled");
    return;
  }

  // Back up now, beside the last backup in Settings.
  if (a === "cloud-backup-now") {
    drawCloudStatus({ step: "busy" });
    drawCloudStatus(
      await backUpNow({
        client: deviceBackup,
        readSave: () => py.saves(),
        online: navigator.onLine,
        paused: quotaPausedUntil("backup"),
      }),
    );
    return;
  }

  // Opens the notice that a cloud save replaced the local one.
  if (a === "cloud-replaced-open") {
    try {
      cloudRestore = await deviceBackup.openReplaced();
      await showFoundSave();
    } catch (error) {
      dialog("Cloud save", `<p>${esc(error.message)}</p>`);
    }
    return;
  }
  // Opens the cloud restore window.
  if (a === "cloud-restore-open") {
    localStorage.setItem(CLOUD_ASKED, "true");
    dialog("Restore from code", cloudRestoreMarkup(btn));
    modal.querySelector("#cloud-restore-code")?.focus();
    return;
  }

  // Discord Dec 17-19 (Relikson, iOS web app): "Find my save" did nothing visible. Every outcome now lands in the window's
  // status line (a toast sits under an open window), the iOS keyboard closes so the line can be seen, and a failure while
  // explaining the error still shows a message.
  if (a === "cloud-restore-find") {
    if (el.disabled) return;
    const input = modal.querySelector("#cloud-restore-code"),
      status = modal.querySelector(".cloud-restore-status"),
      say = (text, muted) => {
        if (!status?.isConnected) return;
        status.classList.toggle("muted", muted);
        status.textContent = text;
        status.scrollIntoView?.({ block: "nearest" });
      };
    input?.blur();
    el.disabled = true;
    say("Looking for your save…", true);
    try {
      cloudRestore = await deviceBackup.fetchSave(input?.value);
      await showFoundSave();
    } catch (error) {
      let reason = "";
      try {
        reason = await explainNetworkError(error);
      } catch {}
      say(
        reason || "Cloud save is unavailable right now. Try again later.",
        false,
      );
    } finally {
      el.disabled = false;
    }
    return;
  }

  // Restores the found cloud save onto this device.
  if (a === "cloud-restore-confirm") {
    const found = cloudRestore;
    if (!found || el.disabled) return;
    el.disabled = true;
    deviceBackup.destroy();
    try {
      await restoreRecovery(found.recovery, {
        loadSave: loadPlayedSave,
        storeSave: storePlayedSave,
      });
      if (!found.replaced) deviceBackup.adopt(found.code, found);
      location.reload();
    } catch (error) {
      deviceBackup.resume();
      dialog("Restore from code", `<p>${esc(error.message)}</p>`);
    }
    return;
  }

  // First-start prompt: turns cloud save on.
  if (a === "cloud-first-on") {
    localStorage.setItem(CLOUD_ASKED, "true");
    deviceBackup.setEnabled(true);
    queueCloudSave();
    showCloudCode("Cloud save is on. Your code:", { fresh: true });
    return;
  }

  // First-start prompt: decide later.
  if (a === "cloud-first-later") {
    localStorage.setItem(CLOUD_ASKED, "true");
    closeDialog();
    return;
  }

  // Deletes the cloud copy of the save.
  if (a === "cloud-delete") {
    if (
      el.disabled ||
      !confirm(
        "Delete your cloud save? It is removed from the server and your code stops working. Progress on this device stays.",
      )
    )
      return;
    el.disabled = true;
    try {
      await deviceBackup.deleteCloud();
      renderSettings();
      toast("Cloud save deleted.");
    } catch (error) {
      dialog("Cloud save", `<p>${esc(error.message)}</p>`);
    } finally {
      el.disabled = false;
    }
    return;
  }

  // Link devices window: create a code, join with one, sync now or unlink (device-sync.js).
  if (
    a === "device-sync-create" ||
    a === "device-sync-join" ||
    a === "device-sync-now" ||
    a === "device-sync-unlink"
  ) {
    if (el.disabled) return;
    const code = document.getElementById("device-link-code")?.value;
    el.disabled = true;

    try {
      const result = await deviceSync.run(
        {
          "device-sync-create": "create",
          "device-sync-join": "join",
          "device-sync-now": "sync",
          "device-sync-unlink": "unlink",
        }[a],
        code,
      );
      await showDeviceSync(
        result.code
          ? { code: result.code }
          : {
              message:
                a === "device-sync-unlink"
                  ? "Device disconnected. Your unlocks have been kept."
                  : "Unlocks synced.",
            },
      );
    } catch (error) {
      dialog(
        "Link devices",
        `<p>${esc(error.message)}</p>${btn("Try again", "device-sync-open")}`,
      );
    } finally {
      el.disabled = false;
    }
    return;
  }

  // Checks for an Android app update.
  if (a === "android-update") {
    if (!window.ShadowNative?.openUpdate || el.disabled) return;
    await persist();
    openAndroidUpdate();
    return;
  }

  // Windows app (launcher build 10; Discord, Just A Rex): the launcher's own update check, now. A found game or app update
  // shows the launcher's Update ready notice in the corner; the toast says what the check found.
  if (a === "data-folder-move" || a === "data-folder-reset") {
    const desktop = dataFolderBridge();
    if (!desktop || el.disabled) return;
    el.disabled = true;
    // The launcher asks and explains in its own windows; on OK it closes the game, moves the data and opens it again.
    try {
      await (a === "data-folder-move"
        ? desktop.moveDataFolder()
        : desktop.resetDataFolder());
    } catch {
      toast("Could not move the game data. Try again later.");
    } finally {
      el.disabled = false;
    }
    return;
  }
  if (a?.startsWith("hd-card-art-")) return hdCardArtAction(a);
  if (a === "desktop-update") {
    const desktop = window.ShadowDesktop;
    if (!desktop?.checkForUpdates || el.disabled) return;
    const label = el.textContent;
    el.disabled = true;
    el.textContent = "Checking…";
    try {
      const r = await desktop.checkForUpdates();
      toast(
        r?.update || r?.app
          ? "An update is ready. Use the notice in the corner to install it."
          : r?.reached === false
            ? "Could not check for updates. Check your internet connection and try again."
            : "You have the latest version.",
      );
    } catch {
      toast("Could not check for updates. Try again later.");
    } finally {
      el.disabled = false;
      el.textContent = label;
    }
    return;
  }
  // Downloads the Android update.
  if (a === "android-download") {
    if (state) await persist();
    openAndroidUpdate();
    return;
  }

  // Opens the Settings screen.
  if (a === "settings") {
    returnScreen = screen;
    go("settings");
    return;
  }
  // Leaves Settings back to the run, room or main menu it was opened from.
  if (a === "settings-back") {
    go(returnScreen);
    if (screen === "duel") scheduleAI();
    return;
  }

  // The code box in Settings (#cheat-code): the backend's 'cheat' action checks the code; a toast says what changed.
  if (a === "cheat") {
    const code = document.querySelector("#cheat-code").value;
    const result = await command("cheat", code);
    toast(
      result?.relic
        ? `${result.relic} added to this run.`
        : result?.cleared
          ? `${result.cleared} has beaten Challenge Level ${result.level}.`
          : code === "wieniehutjunior"
            ? result?.cheat_mode
              ? "Cheat mode on: tap C next to Settings."
              : "Cheat mode off."
            : code === "touchgrass"
              ? "All characters cleared Challenge Levels -1 through 6."
              : code === "alteregos"
                ? "All second variants unlocked."
                : code === "polymerization"
                  ? "All fused relics and their Fusion Materials are shown in Collection."
                  : code === "sleevesforall"
                    ? "Every card sleeve can be chosen in Cosmetics. Achievements are unchanged."
                    : "Testing unlock enabled.",
    );
    return;
  }

  // Options › Save and quit: one tap saves the duel and opens the main menu, where a short message says so (user,
  // 2026-12-25, UI idea 45.3).
  if (a === "pause") {
    clearTimeout(aiTimer);
    await command("duel-checkpoint");
    modal.close();
    go("title");
    toast(
      duelSaveBehind ? SAVE_FAILED : "Duel saved. Resume it with Continue.",
    );
    return;
  }

  // Closes the surrender window and goes on with the duel.
  if (a === "resume-duel") {
    modal.close();
    scheduleAI();
    return;
  }

  // Asks to confirm surrendering the duel.
  if (a === "surrender") {
    dialog(
      "Surrender this run?",
      surrenderMarkup("This ends the current run.", "resume-duel"),
    );
    return;
  }

  // Surrenders the duel.
  if (a === "confirm-surrender") {
    modal.close();
    await completeDuel(1);
    return;
  }

  // Hides the prompt so the board can be looked at.
  if (a === "view-field") {
    hiddenPrompt = engine.pending;
    promptHidden = true;
    renderDuel();
    return;
  }
  // Brings the hidden prompt back.
  if (a === "return-prompt") {
    promptHidden = false;
    renderDuel();
    return;
  }

  // Arrows of a sort prompt (cards in order, top card first): swap the card with its neighbour.
  if (a === "sort-up" || a === "sort-down") {
    const i = +el.dataset.index,
      j = i + (a === "sort-up" ? -1 : 1);
    if (j >= 0 && j < sortOrder.length)
      [sortOrder[i], sortOrder[j]] = [sortOrder[j], sortOrder[i]];
    renderDuel();
    return;
  }

  // Confirms the order chosen in a sort prompt.
  if (a === "sort-confirm") {
    const order = sortOrder.map((_, i) => sortOrder.indexOf(i));
    return respond({ type: R.SORT_CARD, order });
  }

  // Runs an action (summon, activate) chosen from a pile's window.
  if (a === "pile-action") {
    const [player, loc, seq, code] = el.dataset.address.split(",").map(Number);
    const choice = legalCardActions(player, loc, seq, code).find(
      (x) =>
        x.response.action === +el.dataset.action &&
        x.response.index === +el.dataset.index,
    );
    if (!choice) return;
    while (inspectParent) closeDialog(); // pressed in the card's own window: the pile behind it closes too
    closeDialog();
    return stageChoice(choice.response, choice.label, code, {
      controller: player,
      location: loc,
      sequence: seq,
    });
  }
  // A choice button of a duel prompt (data-response: index in engine.choices()): stages it for confirmation.
  if (a === "response") {
    const choice = engine.choices()[+el.dataset.response];
    if (!choice) return;
    const pending = engine.pending,
      source =
        pending.type === M.SELECT_CHAIN
          ? pending.selects?.[choice.response.index]
          : null;
    return stageChoice(
      choice.response,
      choice.label,
      choice.code || pending.code || engine.effect?.code || 0,
      source,
    );
  }

  // Stages a reaction orb choice.
  if (a === "reaction-pick") {
    chooseReaction([+el.dataset.reactionIndex]);
    return;
  }

  // Closes the reaction chooser.
  if (a === "reaction-close") {
    reactionGroup = null;
    renderDuel();
    return;
  }

  // Declines the available reactions (passes the chain window).
  if (a === "reaction-decline") {
    // The second click of a double-click on ✕ is not a pass: the first one only took the picked card back.
    if (performance.now() - choiceBackAt < DOUBLE_TAP_MS) return;
    const pending = engine.pending;
    if (
      !reactionChoices(pending).length &&
      ![M.SELECT_CHAIN, M.SELECT_EFFECTYN].includes(pending?.type)
    )
      return;
    const response = reactionDecline(pending);
    if (response) return respond(response);
    return;
  }

  // Un-stages the staged choice.
  if (a === "choice-back") {
    choiceBackAt = performance.now();
    return unstageChoice();
  }

  // Sends the staged choice to the engine.
  if (a === "choice-confirm") {
    const chosen = stagedChoice;
    if (!chosen || chosen.key !== promptKey()) {
      stagedChoice = null;
      renderDuel();
      return;
    }
    stagedChoice = null;
    return respond(chosen.response);
  }

  // Clears the zones picked in a place prompt.
  if (a === "clear-places") {
    placeSet = [];
    renderDuel();
    return;
  }

  // Sends the picked zones.
  if (a === "confirm-places") {
    const pending = engine.pending;
    if (placeSet.length !== (pending.count || 1)) return;
    const base = engine
      .choices(pending)
      .find((x) => x.response.places)?.response;
    if (base) return respond({ ...base, places: [...placeSet] });
    return;
  }

  // Finishes a select/unselect prompt.
  if (a === "unselect-done")
    return respond({ type: R.SELECT_UNSELECT_CARD, index: null });

  // Picks a random card for the prompt.
  if (a === "random-target") return randomTarget();
  // Sends the selected cards.
  if (a === "confirm-target") return confirmTargets();
  if (a === "cancel-target" && relicSkipAsks(engine.pending, M)) {
    dialog(
      "Pick nothing?",
      `<p>If you pick no cards, this relic's effect does nothing.</p><div class="relic-skip-actions">${duelConfirm("Pick nothing", "relic-skip-confirm")}${duelDecision("Back", "close", "", true)}</div>`,
    );
    return;
  }
  if (a === "relic-skip-confirm") {
    const pending = engine.pending;
    closeDialog();
    if (relicSkipAsks(pending, M))
      respond({ type: R.SELECT_CARD, indicies: null });
    return;
  }
  // Cancels the card prompt (when the rules allow).
  if (a === "cancel-target") {
    const pending = engine.pending,
      type =
        pending?.type === M.SELECT_TRIBUTE
          ? R.SELECT_TRIBUTE
          : pending?.type === M.SELECT_SUM
            ? R.SELECT_SUM
            : pending?.type === M.SELECT_UNSELECT_CARD
              ? R.SELECT_UNSELECT_CARD
              : R.SELECT_CARD;
    return respond(
      type === R.SELECT_UNSELECT_CARD
        ? { type, index: null }
        : { type, indicies: null },
    );
  }

  // flag Dec 1 (f4a2dcf018): a player stuck on Genetic Override's Attribute prompt never found the ✓ (the short Attribute grid
  // leaves it over the board). Tapping the chosen icon of a one-pick Type/Attribute prompt again now confirms it.
  if (a === "announce-pick") {
    const bit = +el.dataset.announce,
      one = engine.pending?.count === 1;
    if (
      one &&
      announcePicks.size === 1 &&
      announcePicks.has(bit) &&
      el.getAttribute("aria-pressed") === "true"
    )
      return confirmAnnounce();
    if (announcePicks.has(bit)) {
      if (!one) announcePicks.delete(bit);
    } else {
      if (one) announcePicks.clear();
      announcePicks.add(bit);
    }
    document
      .querySelectorAll(".prompt [data-announce]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", announcePicks.has(+b.dataset.announce)),
      );
    return;
  }

  // Sends the announced race/attribute.
  if (a === "announce") return confirmAnnounce();

  // Sends the counter amounts.
  if (a === "counters") {
    const counters = [...document.querySelectorAll("[data-counter]")].map(
      (x) => +x.value,
    );
    if (counters.reduce((a, b) => a + b, 0) !== engine.pending.count)
      return toast("Select the required counter total.");
    return respond({ type: R.SELECT_COUNTER, counters });
  }

  // Coin scorecard in the shop: the coin rules and the last duel's rewards.
  if (a === "scorecard") {
    const found = new Set(state.profile?.secret_coin_feats || []);
    dialog(
      "Coin scorecard",
      coinScorecardMarkup(
        content.battleCoinRules,
        state.run?.last_rewards,
        (content.secretCoinRules || []).filter((rule) => found.has(rule.id)),
      ),
    );
    return;
  }

  // Opens the list of the relics in play.
  if (a === "relic-ledger") {
    if (modal.open && modal.querySelector(".reward-screen"))
      showRewardOverlay("Run relics", relicLedgerMarkup(null, false));
    else dialog("Run relics", relicLedgerMarkup());
    return;
  }

  // Opens the Online page of the main menu.
  if (a === "online") {
    menuPage = "online";
    menuPageEntry = "tag";
    menuIndex = 0;
    render();
    return;
  }
  // Returns to the first main menu page.
  if (a === "main-menu") {
    menuPage = "main";
    menuPageEntry = "continue";
    menuIndex = baseMenu.findIndex((item) => item[4] === "continue");
    render();
    return;
  }
  // Endless Mode (user, Dec 19): its challenger is the only opponent, so the deck editor's arrow starts that duel.
  if (
    a === "routes" &&
    screen === "draft" &&
    state.run?.encore_active &&
    state.run.stage === "draft" &&
    !busy
  )
    return startDuel(false, state.run.routes?.[0] ?? 0);
  if (
    [
      "title",
      "characters",
      "routes",
      "draft",
      "shop",
      "achievements",
      "relics",
      "collection",
      "stats",
      "cosmetics",
    ].includes(a)
  )
    go(a);
}

// Solo deck editor only. Tag's sort and deck-status menus carry the same attributes (for their CSS); answering them
// drew the solo editor over the Tag room, where taps did nothing (Mugen101, Discord 2026-11-08).
document.addEventListener("change", (e) => {
  if (screen !== "draft") return;
  if (
    e.target &&
    e.target.dataset &&
    e.target.dataset.draftSort !== undefined
  ) {
    draftSort = e.target.value;
    if (!isModDeckKey(draftSort)) rememberDeckSort({ sort: draftSort });
    renderDraft();
  }
  if (e.target?.dataset?.draftDeck !== undefined) {
    draftDeck = e.target.value;
    rememberDeckSort({ status: draftDeck });
    renderDraft();
  }
});

// Sliders preview every movement; the settings are saved once, when the slider is released.
document.addEventListener("change", (e) => {
  const volume = isSoundLine(e.target.id);
  if (volume) {
    settleLine(e.target, state.settings);
    playVolumeSample(e.target.id);
  }
  // Zooming while the slider moves would pull it away from the pointer.
  if (e.target.id === "ui-scale") applyDisplayOptions(state.settings);
  if (
    volume ||
    ["manual-response-window", "cpu-delay", "fps-cap", "ui-scale"].includes(
      e.target.id,
    )
  )
    void command("settings", state.settings);
});
// Live inputs: the card/name picking search boxes (debounced 120 ms), then the CPU delay and other sliders below.
document.addEventListener("input", async (e) => {
  if (
    e.target.id === "card-pick-search" ||
    e.target.id === "name-pick-search"
  ) {
    const cardSearch = e.target.id === "card-pick-search";
    (cardSearch ? cardPick : namePick).q = e.target.value;
    clearTimeout(pickSearchTimer);
    pickSearchTimer = setTimeout(
      cardSearch ? refreshCardPick : refreshNamePick,
      120,
    );
    return;
  }
  if (e.target.id === "cpu-delay") {
    const value = Math.max(0, Math.min(1000, Number(e.target.value) || 0));
    state.settings.cpuDelay = value;
    e.target.nextElementSibling.textContent = `${value} ms`;
  }
  if (e.target.id === "manual-response-window") {
    const value = Math.max(0, Math.min(2000, Number(e.target.value) || 0));
    state.settings.manualResponseWindow = value;
    e.target.nextElementSibling.textContent = `${value} ms`;
  }
  if (e.target.id === "fps-cap") {
    state.settings.fpsCap = +e.target.value;
    e.target.nextElementSibling.textContent = e.target.value + " FPS";
    applyDisplayOptions(state.settings);
  }
  if (e.target.id === "ui-scale")
    state.settings.uiScale = slideUiScale(e.target);
  if (e.target.id === "deck-columns") {
    const value = +e.target.value;
    state.settings.deckColumns = value;
    e.target.nextElementSibling.textContent = deckColumnsLabel(value);
    applyDisplayOptions(state.settings);
  }
  if (isSoundLine(e.target.id)) {
    state.settings[e.target.id] = +e.target.value;
    e.target.nextElementSibling.textContent = e.target.value + "%";
    slideLine(e.target, state.settings);
    for (const all of document.querySelectorAll("[data-mute-all]"))
      all.checked = lineMuted(state.settings, "master");
    track(screenMusic());
  }
  if (e.target.id === "announce-search") {
    const query = e.target.value.toLowerCase();
    document
      .querySelectorAll(".prompt [data-response]")
      .forEach(
        (b) => (b.hidden = !b.textContent.toLowerCase().includes(query)),
      );
  }
});

// Escape (and a right-click on empty space) also closes menus on PC (Prunk44, 2026-11-12): it presses the open window's
// visible Close button, or on a menu screen its Back/close button. Never during a run's screens or a duel, where the
// header close leaves to the main menu; right-click on cards keeps inspecting them.
const MENU_SCREENS = [
  "settings",
  "cosmetics",
  "collection",
  "achievements",
  "stats",
  "tutorial",
  "gallery",
  "mod-page",
];
// The function Escape/right-click should run now: close the topmost window, or the menu screen's Back/close button; null when nothing applies.
function escapeTarget() {
  if (modal.open) {
    if (modal.querySelector(".inspect,.pile-inspection")) return closeDialog;
    const close = [
      ...modal.querySelectorAll(
        '[data-do="close"],[data-do="reward-overlay-close"]',
      ),
    ].find((b) => b.offsetParent && !b.disabled);
    return close ? () => close.click() : null;
  }
  // Any other window (card search, a pack's cards, the upload reminder) closes like the controller's B closes it.
  const other = [...document.querySelectorAll("dialog[open]")]
    .filter((openDialog) => openDialog !== modal)
    .pop();
  if (other)
    return () => {
      if (other.dispatchEvent(new Event("cancel", { cancelable: true })))
        other.close();
    };
  if (revealAsked()) return () => closeRevealQuestion({ refocus: true });
  if (!MENU_SCREENS.includes(screen) || tagUI || lesson) return null;
  const back = [
    ...app.querySelectorAll(
      '[data-do="settings-back"],[data-do="tutorial-back"],[data-do="collection-collector-back"],header [data-do="title"]',
    ),
  ].find((b) => b.offsetParent && !b.disabled);
  return back ? () => back.click() : null;
}
installEscapeInspection(
  () => !!escapeTarget(),
  () => escapeTarget()?.(),
);
// Previous / Next in the card window and the full-size art (card-nav.js, user 2026-11-14). A step replaces the window
// in place, so Close still returns to whatever the first card was opened over (a pile or pack list).
installCardNav({
  modal,
  image,
  hasCard: (id) => !!card(id),
  poolCard: (i) => state.run?.pool?.[i],
  openCard: (id, pool, el) => {
    if (screen === "duel") setPreview(id, el);
    inspect(id, pool);
    if (screen === "duel") addPileActions(el);
  },
  shop: () => (tagUI ? tagUI.view?.run : state.run)?.shop,
  openShop: (index) => {
    const el = { dataset: { index: String(index) } };
    if (tagUI) tagUI.action("item", el).catch((e) => toast(e.message));
    else action("item-info", el);
  },
  keepParent: (keep) => {
    const parent = inspectParent;
    try {
      keep();
    } finally {
      inspectParent = parent;
    }
  },
});
// Right-click only. A long press on Android also fires contextmenu, after the hold has already opened the card window,
// and it closed that window again at once (player report, 2026-11-13): touch never closes anything here.
let lastTouchAt = -1e9;
// Remembers the time of the last touch, so the right-click handler can tell a touch from a mouse.
document.addEventListener(
  "touchstart",
  () => {
    lastTouchAt = performance.now();
  },
  { capture: true, passive: true },
);
// Right-click closes only an open window, and only once it has been open 300 ms (user, 2026-11-13): the right-click that
// opens a window (a pack in the shop, a relic, a card) must not also close it. Escape still handles menu screens.
let modalOpenedAt = -1e9;
// Records when the window opened (right-click closes it only after 300 ms).
new MutationObserver(() => {
  if (modal.open) modalOpenedAt = performance.now();
}).observe(modal, { attributes: true, attributeFilter: ["open"] });
// True once the open window has been open 300 ms.
const rightClickCloses = () =>
  modal.open && performance.now() - modalOpenedAt >= 300;
// Right-click means cancel: closes the open window or the menu screen (see the Discord note below).
document.addEventListener("contextmenu", (e) => {
  if (
    e.pointerType === "touch" ||
    e.pointerType === "pen" ||
    performance.now() - lastTouchAt < 2500
  )
    return;
  // Discord Dec 9 (WhiteTetsu, Firefox): a right-click meant as cancel opened the browser's menu when it landed on a button
  // in the window or came in its first 300 ms. While a window is open the browser menu never opens; text fields keep it.
  if (
    document.querySelector("dialog[open]") &&
    !e.target.closest?.('input,textarea,select,[contenteditable="true"]')
  )
    e.preventDefault();
  if (!rightClickCloses()) return;
  if (
    e.target.closest?.(
      "[data-inspect],[data-preview],[data-hand],[data-zone],.cardbtn,button,a,input,select,textarea,.sleeve-picker",
    )
  )
    return;
  const target = escapeTarget();
  if (target) {
    e.preventDefault();
    target();
  }
});

// Space never skips Battle while the cancel guard has it disabled.
installDuelKeys({
  root: app,
  inDuel: () => screen === "duel" && !cpuViewer,
  canAct: () =>
    !busy &&
    performance.now() >= battleBlockedUntil &&
    !document.querySelector(
      ".encounter-cinematic,.legendary-summon,.exodia-finale",
    ),
  logOpen: () => modal.open && !!modal.querySelector(".duel-log"),
  openLog: () => action("log"),
  closeLog: () => {
    closeDialog();
    scheduleAI();
  },
  options: () => {
    const el = [
      ...app.querySelectorAll('[data-do="duel-options"],[data-do="pause"]'),
    ].find(padUsable);
    if (el && !modal.open) el.click();
  },
});

// Every other hotkey (hotkeys.js keymap, user 2026-11-24). Each one presses a button the screen already shows, so
// what a click checks still applies; a handler returns false when its button isn't there and the key stays free.
hotkeys.setSource(() => state?.settings?.hotkeys);
// The element hotkeys act within (the open modal or #app), or null while a cutscene or loading blocks hotkeys.
function hotkeyScope() {
  if (
    !content ||
    screen === "loading" ||
    document.querySelector(
      ".encounter-cinematic,.legendary-summon,.exodia-finale,.pack-theatre,.lesson-coach.shop-tour",
    )
  )
    return null;
  if (modal.open) return modal.querySelector(".inspect") ? "card" : "dialog";
  if (document.querySelector("dialog[open]")) return "dialog";
  if (screen === "tag")
    return app.querySelector('[data-do="buy-selected"]') ? "shop" : "menu";
  return ["duel", "shop", "draft", "routes", "title"].includes(screen)
    ? screen
    : "menu";
}
// Clicks the first usable (enabled, visible) button matching the selector; false when none, or while busy.
const pressVisible = (selector, scope = app) => {
  const el = [...scope.querySelectorAll(selector)].find(padUsable);
  if (!el || busy) return false;
  el.click();
  return true;
};
// The card under the mouse: the same card a controller's X would inspect. Without one, a duel card with the keyboard focus
// (Tab): the card menu's Inspect button was the keyboard's other way in (user, Dec 15).
function inspectHovered() {
  const pick = (el) =>
    el?.closest?.("[data-inspect],[data-preview],[data-code],[data-id]");
  let el = pick([...document.querySelectorAll(":hover")].pop());
  if (
    !el &&
    screen === "duel" &&
    !modal.open &&
    document.activeElement?.closest?.(".duel")
  )
    el = pick(document.activeElement);
  return !!el && inspectElement(el);
}
// Tabs: Settings, Duel settings, Collection, Stats and the deck editor's card-kind tabs.
// A controller passes its selection: on a tab it steps that row of tabs, anywhere else the screen's main tabs first
// (in Collection > Relics the relic kinds are tabs too, and took every press, so the shoulder buttons could not leave Relics).
function stepTab(dir, from = null) {
  const area = modal.open ? modal : app,
    rows = [
      '[role="tablist"] [role="tab"]',
      ".draft-tabs [data-draft-tab]",
      ".collection-nav button",
    ];
  if (from)
    rows.sort(
      (a, b) =>
        from.matches(b) - from.matches(a) ||
        (b === ".collection-nav button") - (a === ".collection-nav button"),
    );
  for (const selector of rows) {
    const tabs = [...area.querySelectorAll(selector)].filter(padUsable);
    if (tabs.length < 2) continue;
    const current = tabs.findIndex(
      (tab) =>
        tab.getAttribute("aria-selected") === "true" ||
        tab.classList.contains("active") ||
        tab.classList.contains("primary"),
    );
    const index =
        (((current < 0 ? 0 : current + dir) % tabs.length) + tabs.length) %
        tabs.length,
      next = tabs[index];
    next.click();
    next.focus?.({ preventScroll: true });
    // For the controller: finds the tab again after the click re-rendered it, so a selection that was on a tab follows it.
    return Object.assign(
      () =>
        [...area.querySelectorAll(selector)].filter(padUsable)[index] || null,
      { list: tabs },
    );
  }
  return false;
}
const hotkeyHandlers = {
  inspect: () => inspectHovered(),
  settings: () => {
    if (busy) return false;
    if (screen === "duel") {
      if (cpuViewer) return false;
      action("duel-settings");
      return true;
    }
    if (pressVisible('[data-do="settings"]')) return true;
    if (screen !== "title") return false;
    action("settings");
    return true;
  },
  "shop.buy": () => pressVisible('[data-do="buy-selected"]'),
  "shop.reroll": () => pressVisible('[data-do="shop-reroll"]'),
  "shop.next": () =>
    pressVisible(
      screen === "draft" ? ".draft-next" : '.shop-next[data-do="routes"]',
    ),
  "shop.deck": () =>
    pressVisible(
      screen === "draft"
        ? '[data-do="reward-return"],[data-do="shop"]'
        : '[data-do="draft"]',
    ),
  "deck.search": () => {
    if (pressVisible("[data-effect-search]")) return true;
    const box = [
      ...app.querySelectorAll(
        '#collection-search,#collector-search,input[type="search"]',
      ),
    ].find(padUsable);
    if (!box) return false;
    box.focus();
    box.select?.();
    return true;
  },
  "card.lookup": () => lookupOnScreen() && !busy && showCardLookup(),
  "tab.prev": () => stepTab(-1),
  "tab.next": () => stepTab(1),
  "title.prev": () => {
    action("menu-prev");
    return true;
  },
  "title.next": () => {
    action("menu-next");
    return true;
  },
};
// The numbered choices outside a duel: the opponents on the duel select screen, left to right.
function routeChoice(i) {
  if (screen !== "routes") return false;
  const starts = [...app.querySelectorAll('.routes [data-do="start"]')].filter(
    padUsable,
  );
  if (!starts[i] || busy) return false;
  starts[i].click();
  return true;
}
for (const choice of [1, 2, 3, 4, 5])
  hotkeyHandlers["choice-" + choice] = () => routeChoice(choice - 1);
hotkeys.installHotkeys({
  scope: hotkeyScope,
  handlers: hotkeyHandlers,
  repeats: new Set(["tab.prev", "tab.next", "title.prev", "title.next"]),
});

// B / Circle (user, 2026-11-15): Android also turns a controller's B into its Back button, so one press can arrive twice;
// whichever comes first handles it. Back closes a card's Summon / Set / Inspect menu before anything else.
window.androidBack = () => {
  if (performance.now() - (window.padBackAt || 0) < 500) return;
  window.androidBackAt = performance.now();
  if (document.querySelector(".action-pop")) {
    removeActions();
    return;
  }
  if (closeRevealQuestion()) return;
  const reminder = document.querySelector(".replay-upload-reminder[open]");
  if (reminder) {
    reminder.close();
    return;
  }
  const snapshotWindow = document.querySelector("#dual-screen-export[open]");
  if (snapshotWindow) {
    snapshotWindow.close();
    return;
  }
  if (screen === "loading" || document.querySelector(".exodia-finale")) return;
  if (modal.open) {
    closeDialog();
    if (screen === "duel") scheduleAI();
  } else if (document.querySelector("dialog.card-lookup[open]")) {
    /* Card lookup and the filter windows over it: the top one closes (they were left open behind the main menu). */ [
      ...document.querySelectorAll(
        "dialog.card-lookup[open],dialog.effect-search[open]",
      ),
    ]
      .pop()
      .close();
  } else if (cpuViewer) {
    cpuViewer.back();
  } else if (collectionDeckEditor) {
    collectionDeckEditor.back();
  } else if (duelBets) {
    duelBets.back();
  } else if (tagUI) tagUI.action("exit", { dataset: {} });
  else if (screen === "duel")
    action("duel-options"); // not "pause": one Back must not leave
  else if (screen === "settings") action("settings-back");
  else go("title");
};

// Use the same visible cancel button as a left click; never invent a response for forced prompts.
// Right-click in a duel acts as cancel/decline: presses the visible Decline or Cancel button (the browser menu never opens).

document.addEventListener("contextmenu", (e) => {
  if (e.button !== 2 || e.pointerType === "touch" || screen !== "duel") return;

  e.preventDefault();

  if (
    document.querySelector(
      ".encounter-cinematic,.legendary-summon,.exodia-finale",
    )
  )
    return;

  // The effect chooser is on top of everything: a right-click cancels it, never the offer behind it.
  const chooser = chooserCancel(app);
  if (chooser) {
    chooser.click();
    return;
  }

  // A right-click on a card you can see opens its window (Tag Duels and watched CPU duels too), busy or not, like holding
  // it on a touch screen; a quick click only, since holding the right button is the "No chain" hold (user, Dec 15).
  // Dec 23c: a visible "Do not chain" button wins, so the right-click declines without opening the card window.
  const declining =
    !busy &&
    [...app.querySelectorAll("button.reaction-decline")].some(
      (button) => !button.disabled && button.checkVisibility(),
    );
  const read =
    performance.now() - lastTouchAt >= 2500 &&
    rightClickCard(e, modal, performance.now() - rightClickDownAt, declining);
  if (read) {
    removeActions();
    inspectElement(read);
    return;
  }

  if (busy) return;

  const scope = modal.open ? modal : app;

  const cancel = [
    ...scope.querySelectorAll("button.reaction-decline,button.duel-cancel"),
  ].find((button) => !button.disabled && button.checkVisibility());

  cancel?.click();
});

// Dec 24 (user: "add a search on the booster packs inspection list"): on Collection › Packs the box filters as you
// type, 300 ms after the last letter (pack names and the names of the cards inside, packHoldsCard), and keeps its focus
// and caret through the redraw. One listener on the document; the other tabs still wait for Search or Enter, since the
// Cards tab redraws thousands of cards.
let collectionPackSearchTimer = 0;
document.addEventListener("input", (e) => {
  if (e.target?.id !== "collection-search" || collectionKind !== "packs")
    return;
  clearTimeout(collectionPackSearchTimer);
  collectionPackSearchTimer = setTimeout(() => {
    const box = document.querySelector("#collection-search");
    if (
      screen !== "collection" ||
      collectionKind !== "packs" ||
      !box ||
      box.value === collectionQuery
    )
      return;
    const focused = document.activeElement === box,
      at = [box.selectionStart, box.selectionEnd];
    collectionQuery = box.value;
    renderCollection();
    const next = document.querySelector("#collection-search");
    if (!focused || !next) return;
    next.focus({ preventScroll: true });
    try {
      next.setSelectionRange(at[0], at[1]);
    } catch {}
  }, PACK_SEARCH_MS);
});
// Enter in a search box presses its Search button (user, 2026-11-18): Collection and the Ultimate Collector screen.
// Discord Dec 9 (Qetali, browser): Enter after typing a code presses its button too (cloud save, Link devices, Testing
// Code; room codes do it in code-field.js).
const SEARCH_BUTTONS = {
  "collection-search": '[data-do="collection-search"]',
  "collector-search": '[data-collector="search"]',
  "cloud-restore-code": '[data-do="cloud-restore-find"]',
  "device-link-code": '[data-do="device-sync-join"]',
  "cheat-code": '[data-do="cheat"]',
};
// Enter in a search box presses that search's button.
document.addEventListener("keydown", (e) => {
  const target =
    e.key === "Enter" && !e.isComposing && SEARCH_BUTTONS[e.target?.id];
  if (!target) return;
  const button = document.querySelector(target);
  if (!button) return;
  e.preventDefault();
  button.click();
});
// Enter or Space on the emote button opens the emote picker.
window.addEventListener("keydown", (e) => {
  if (
    ["Enter", " "].includes(e.key) &&
    e.target?.dataset?.do === "duel-emotes"
  ) {
    e.preventDefault();
    action("duel-emotes", e.target);
    return;
  }
  if (
    ["Enter", " "].includes(e.key) &&
    e.target?.dataset?.do === "device-secret"
  ) {
    e.preventDefault();
    action("device-secret", e.target);
    return;
  }
});

// Game startup: language, Python/Pyodide, game data, save loading, cloud sync, mods and notices, ending on the title screen. Progress is shown by the loading screen; failures end on the "Could not start" screen (boot-diagnostics.js).
async function boot() {
  installRelicSiteBridge(() => state); // the relic site's calculators can read this run (user Dec 24)
  let rescueSave = null; // Dec 23b: the save text as read, for the way out of a failed start (saveRescue)
  try {
    // Interface language: the player's saved choice, else the browser's language (2026-11-08).
    await setLanguage(savedLanguage() || browserLanguage(), {
      remember: false,
    }).catch((error) => console.warn("Language", error));
    resetLocalizedCards();

    // Ask about an update first: it would replace everything loaded below. A slow check must not hold up the game.
    let updatePromptOpen = false;
    const updateCheck = startupAndroidUpdate({
      native: window.ShadowNative,
      online: navigator.onLine,
      language: updateLanguage(),
      prompt: async (version) => {
        while (modal.open)
          await new Promise((resolve) =>
            modal.addEventListener("close", resolve, { once: true }),
          );
        updatePromptOpen = true;
        dialog(
          "Update",
          `<p>Would you like to update to version ${esc(version)}?</p><div class="actions">${btn("Update", "android-download")}${btn("Close", "close")}</div>`,
          false,
        );
        await new Promise((resolve) =>
          modal.addEventListener("close", resolve, { once: true }),
        );
        updatePromptOpen = false;
      },
    });
    await Promise.race([
      updateCheck,
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
    if (updatePromptOpen) await updateCheck;

    document.querySelector("#loading-status").textContent =
      "Step 1 of 6 · Reading game data and saved progress…";

    await installDesktopStorage();
    // Cloud save on two devices (2026-12-01): compare with the cloud save while the game loads (cloudSyncBeforeLoad).
    const cloudSyncCheck =
      SB_MODE ||
      !uploadAllowed("backup") ||
      new URLSearchParams(location.search).has("desktop")
        ? null
        : deviceBackup.syncCheck(loadPlayedSave);

    // campaign-pyc.zip: the same Python precompiled (tools/compile_campaign_pyc.mjs); without it Python compiles the
    // sources as before.
    const [files, meta, bytecode] = await Promise.all([
      fetch("campaign-files.json", { cache: "no-store" }).then((response) =>
        response.json(),
      ),
      fetch("content.json", { cache: "no-store" }).then((response) =>
        response.json(),
      ),
      fetch("campaign-pyc.zip", { cache: "no-store" })
        .then((response) => (response.ok ? response.arrayBuffer() : null))
        .catch(() => null),
    ]);
    content = meta;
    attachContent(content, displayCardText);
    juice.setDefeatVoices(content.loseVoices);
    for (const cardInfo of [...content.cards, ...(content.tokenCards || [])])
      if (!cardsById.has(cardInfo.id)) cardsById.set(cardInfo.id, cardInfo);
    setupRandomCards({ content, cardsById, cardImages });

    await Promise.all([
      preloadCards(
        [...content.cards, ...(content.tokenCards || [])],
        ({ loaded, total, failed, bytes }) => {
          document.querySelector("#loading-count").textContent =
            `${loaded.toLocaleString()} / ${total.toLocaleString()} cards${bytes ? ` · ${(bytes / 1048576).toFixed(1)} MB artwork read` : ""}`;

          const bar = document.querySelector("#loading-progress");
          bar.max = Math.max(1, total);
          bar.value = loaded;

          document.querySelector("#loading-status").textContent = failed
            ? `${failed} images could not load; checking remaining cards…`
            : "Step 2 of 6 · Loading card artwork…";
        },
      ),
    ]);

    const preloadVisuals = SB_MODE
      ? false
      : await chooseStartupPreload(document.querySelector(".loading")); // Shadow Betting starts sooner, unasked

    document.querySelector("#loading-status").textContent =
      "Step 3 of 6 · Starting campaign runtime…";
    // Python reads its standard library from python_stdlib.zip. It is checked first and the checked bytes are what Pyodide
    // loads. The exit(1) reports (Discord, 2026-11-17 to 11-20) came from phones in Arabic and other languages whose time
    // zone names Python could not read: asciiTimeZoneNames() gives Pyodide English names (python-core.js, boot-diagnostics.js).
    // The Linux app serves the game over its own ygo:// scheme, and WebKitGTK gives those responses no Content-Type header,
    // so WebAssembly.instantiateStreaming refuses the wasm ("Unexpected response MIME type", Discord 2026-11-23: stuck on
    // Starting campaign runtime). Off http(s), read the bytes first; the web and Android builds are unchanged.
    // Python runs in its own worker (python-host.js, 2026-12-09: a purchase, a reroll or a duel's finish froze the screen
    // for 0.5-2 s on slow phones); a WebView that cannot run it starts Python on the page as before. ?python=page forces that.
    const httpPage = /^https?:$/.test(location.protocol);
    if (!httpPage) wasmFromBytes();
    const pyIndex = new URL("pyodide/", location.href).href,
      pyErrors = stderrTail();
    bootDiag = { stage: "python", zip: null, stderr: pyErrors.lines };
    try {
      py = await startPython({
        indexURL: pyIndex,
        retry: startupRetried(),
        fromBytes: !httpPage,
        stderr: pyErrors.write,
        ...(new URLSearchParams(location.search).get("python") === "page"
          ? { worker: false }
          : {}),
      });
    } catch (error) {
      bootDiag.zip = error?.report || null;
      throw error;
    }
    bootDiag.zip = py.report;
    bootDiag.stage = "campaign";

    // Mods add files in their own folders (/game/mods/<mod>/...); python-core.js makes each nested path's folder first.
    await py.files(files);
    await py.bytecode(bytecode);

    await cloudSyncBeforeLoad(cloudSyncCheck);
    saveOwner.claim(); // Dec 24: an older copy of the game stops saving before this one reads the save
    // A mod with its own save (mod.json "separateSave") never reads or writes the normal save (mod-loader.js modSave).
    const stored = modSave.active()
      ? await modSave.load()
      : window.ShadowNative
        ? await ShadowNative.load()
        : localStorage.getItem("shadow-run-mobile") || "{}";

    // Every readable save file is restored, so a damaged save no longer stops every start (save-files.js). Text that is not
    // a save at all used to stop here; since Dec 23b (itch.io, xyncht) the player gets a way out instead (saveRescue): a
    // cloud save code, a save file, or a new save, with the damaged text kept as a copy first.
    rescueSave = stored;
    let saved = {},
      saveDamaged = false,
      saveFresh = false;
    try {
      ({ files: saved, damaged: saveDamaged } = readSaveFiles(stored));
    } catch {
      saveFresh = await saveRescue(stored, true); // true when the copy was kept
    }

    await py.restoreSaves(saved);
    if (
      !modSave.active() &&
      !window.ShadowNative &&
      !saveDamaged &&
      Object.keys(saved).length
    )
      bootSave = stored;
    storageWatch.arm();

    document.querySelector("#loading-status").textContent =
      "Step 4 of 6 · Restoring campaign…";

    await py.run(
      // game_path puts the folders of game/ on sys.path; /game itself holds the installed mods' Python (mods.<name>).
      "import sys\nsys.path[:0]=['/game/game','/game']\nimport game_path\ngame_path.install()\nimport mobile_backend",
    );
    await refreshContentFromPython(py, content);
    const bootRestore = await command("init");
    applyCompatibilityMode();
    applyEffectOptions(state.settings.effectsOff);
    applyOrientation();
    applyDisplayOptions(state.settings);
    setJapaneseNames(state.settings.japaneseNames, japaneseNames);
    if (
      preloadVisuals &&
      !state.settings.simpleBackgrounds &&
      !state.settings.performanceMode &&
      !compatibilityEnabled()
    ) {
      document.querySelector("#loading-status").textContent =
        "Step 4 of 6 · Loading background videos…";
      await preloadAllBackgrounds(({ loaded, total }) => {
        document.querySelector("#loading-count").textContent =
          `${loaded} / ${total} backgrounds loaded`;
        const bar = document.querySelector("#loading-progress");
        bar.max = total;
        bar.value = loaded;
      });
    }

    document.querySelector("#loading-status").textContent =
      "Step 5 of 6 · Loading sounds and selected assets…";

    const effects = await preloadStartupAssets(
      ({ loaded, total, bytes }) => {
        document.querySelector("#loading-count").textContent =
          `${loaded} / ${total} assets · ${(bytes / 1048576).toFixed(1)} MB`;
        const bar = document.querySelector("#loading-progress");
        bar.max = total;
        bar.value = loaded;
      },
      {
        images: preloadVisuals,
        music: preloadVisuals,
        local: await assetsAreLocal(),
      },
    );

    // Finisher voice lines play from their downloaded files (juice.js), so they skip the up-front decode.
    if (bootDiag) bootDiag.stage = "sounds";
    document.querySelector("#loading-status").textContent =
      "Step 6 of 6 · Preparing sound effects…";
    const soundCheck = await preloadSoundEffects(
      effects.filter(
        (path) => !/\/(?:kill-[a-z]+|you-lose)\.wav$|\/sfx\/lose\//.test(path),
      ),
    );
    if (soundCheck.undecodable || soundCheck.failed)
      console.warn("Sound effects unavailable:", soundCheck);

    if (SB_MODE) {
      await openDuelBets();
      clearRetry();
      window.shadowTest = {
        command,
        state: () => state,
        engine: () => engine,
        screen: () => screen,
        go,
        duelBets: () => duelBets,
        respond,
      };
      return;
    }
    screen = "title";
    render();
    for (const notice of [
      globalThis.ygoSaveFromCopy && SAVE_FROM_COPY,
      saveDamaged && SAVE_DAMAGED,
      saveFresh && SAVE_FRESH, // Dec 23b
      bootRestore?.runSetAside && RUN_SET_ASIDE,
    ])
      if (notice) toast(notice);
    await notices();
    document.dispatchEvent(
      new CustomEvent("game-startup-ready", {
        detail: { newDevice: Object.keys(saved).length === 0 },
      }),
    );
    if (
      !new URLSearchParams(location.search).has("desktop") &&
      uploadAllowed("backup")
    )
      cloudStartup(Object.keys(saved).length === 0);
    firefoxNotice();
    soundNotice(soundCheck);
    dualAskReady = true;
    askDualScreens();
    if (new URLSearchParams(location.search).has("desktop")) {
      if (new URLSearchParams(location.search).get("mode") === "cpu")
        await openCPU();
      else await openTag();
    }
    if (uploadAllowed("progress")) startDeviceSync();
    clearRetry();
    bootFinished();
    void modStartup();
    {
      const scenario = modTestScenario();
      if (scenario) void startTestDuel(scenario);
      setTestDuelStarter(restartTestDuel);
    }

    window.shadowTest = {
      cloudSyncAsk,
      command,
      state: () => state,
      collector: () => (tagUI?.isCollector ? tagUI : null),
      engine: () => engine,
      screen: () => screen,
      go,
      startDuel,
      respond,
    };
  } catch (e) {
    console.error(e);
    // Python failing to start is retried once on its own; the delay lets pwa.js apply a waiting update first.
    const retried = startupRetried(),
      retrying =
        bootDiag?.stage === "python" &&
        retryOnce({ reload: () => setTimeout(() => location.reload(), 600) });
    const report = bootDetails({
      version: replayVersion,
      error: e,
      zip: bootDiag?.zip,
      stderr: bootDiag?.stderr,
      native: !!window.ShadowNative,
      retried,
      desktop:
        window.ShadowDesktop?.platform ||
        (window.ShadowDesktop ? "windows" : null),
      stage: bootDiag?.stage,
    });
    app.innerHTML = retrying
      ? `<section class="loading"><img class="loading-wizard" src="assets/time-wizard.png" alt="Time Wizard"><h1>Could not start</h1><p>Retrying once…</p></section>`
      : `<section class="loading"><img class="loading-wizard" src="assets/time-wizard.png" alt="Time Wizard"><h1>Could not start</h1>${
          bootDiag?.stage === "python"
            ? // Python still failed after the retry: what to do, in the player's language; the technical error stays in Details.
              `<p>The game engine could not start on this device. Your saves are safe.</p><p>${window.ShadowDesktop?.platform === "linux" ? "Close the app and open it again. If it keeps happening, update your system (WebKitGTK), then press Copy details and send them to us on Discord." : window.ShadowDesktop ? "Close the app and open it again. If it keeps happening, update Windows and Microsoft Edge WebView2, then press Copy details and send them to us on Discord." : window.ShadowNative ? "Close the app fully and open it again. If it keeps happening, update Android System WebView and Chrome from the Play Store, then press Copy details and send them to us on Discord." : "Close this tab and open the game again. If it keeps happening, update your browser or try another one, then press Copy details and send them to us on Discord."}</p>`
            : `<p>${esc(e.message)}</p>`
        }<button id="retry-startup">Retry loading</button><details class="boot-details"><summary>Details</summary><pre>${esc(report)}</pre></details><button id="copy-boot-details">Copy details</button></section>`;
    document
      .querySelector("#retry-startup")
      ?.addEventListener("click", () => location.reload());
    const copyButton = document.querySelector("#copy-boot-details");
    copyButton?.addEventListener("click", async () => {
      copyButton.textContent = (await copyText(report))
        ? "Copied"
        : "Copy failed";
    });
    // Dec 23b (itch.io, xyncht): a start that failed after the save was read also offers the way out (cloud code, file).
    if (!retrying && rescueSave !== null && bootDiag?.stage === "campaign")
      void saveRescue(rescueSave, false, app.querySelector(".loading"));
    // A broken start may already be fixed by a newer version: the web app applies a waiting update at once (pwa.js).
    document.documentElement.dataset.bootFailed = "true";
    window.dispatchEvent(new Event("ygo-boot-failed"));
  }
}

boot();

let tagCloudPhase = null;

let tagUI = null,
  tagOffline = null,
  tagDuelQueue = Promise.resolve(),
  tagFinalePlayed = false;
// A screen entrance plays when this key changes; online screens count their phase, tab and view.
mountCardLoading(app);
mountNextDuelShine(app);
mountMenuFeel(app, (root) =>
  screen === "tag"
    ? [
        "tag",
        tagUI?.mode ?? tagUI?.view?.phase,
        tagUI?.tab,
        root.classList[0],
        root.querySelector(
          ":scope>:is(section,div):not(.tag-status,.game-vector-background)",
        )?.classList[0],
      ].join(":")
    : screen === "title"
      ? "title:" + menuPage
      : screen,
);

const desktopToken = new URLSearchParams(location.search).get("desktop");

// Windows app: shows the native overlay again when a window closes over an online duel.
modal.addEventListener("close", () => {
  if (desktopToken && tagUI)
    desktopRPC("native-visible", true).catch(console.error);
});

// POSTs an action to the Windows app's local /desktop-rpc endpoint with the launcher token (desktop launcher only).
async function desktopRPC(action, value) {
  const response = await fetch("/desktop-rpc", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shadow-Token": desktopToken,
    },
    body: JSON.stringify({ action, value }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data.result;
}

// Startup can finish before the native child attaches; retry that handshake only.
// Tells the Windows launcher where the game's window content is so its native overlay can line up (retries via `attempt`).

async function reportDesktopLayout(attempt = 0) {
  if (!desktopToken) return;

  try {
    const result = await desktopRPC("browser-layout", {
      height: innerHeight,
      dpr: devicePixelRatio,
    });
    if (!result?.attached && attempt < 40)
      setTimeout(() => reportDesktopLayout(attempt + 1), 250);
  } catch (error) {
    console.error(error);
  }
}

if (desktopToken) setTimeout(() => reportDesktopLayout(), 0);

// Windows app: tells the launcher the new layout.
window.addEventListener("resize", () => {
  if (desktopToken) reportDesktopLayout();
  if (desktopToken && tagUI && screen === "duel")
    desktopRPC(
      "native-layout",
      (app.querySelector("header")?.getBoundingClientRect().bottom || 0) /
        innerHeight,
    ).catch(console.error);
});

// Opens the Ultimate Collector lobby, or the Draft Duel lobby when draftMode is true (both use the online room machinery).
async function openCollector(draftMode = false) {
  if (tagUI) return;
  tagOffline = state;
  screen = "tag";
  tagDuelQueue = Promise.resolve();

  const owner = new (draftMode ? DraftUI : CollectorUI)({
    onSpectate: (spec) => openSpectator(spec),
    sleeve: () => sleevePayload(state.settings, state.profile, content),
    shiny: () => shinyPayload(state.profile),
    root: app,
    content,
    profile: state.profile,
    backend: command,
    image,
    inspect,
    inspectPack,
    dialog,
    openPacks: presentPacks,
    getSlots: () => state.slots,
    onResult: (won) => track(won ? "victory" : "defeat"),
    onCheckpoint: () => persist(true),
    // Draft Random Pack cards (2026-11-16): added to the card tables, the duel engine and the background drawing.
    randomCards: {
      add: addDraftRandomCards,
      prepare: prepareEngine,
      draw: drawInBackground,
    },

    onView: (view) => {
      if (tagUI !== owner) return;
      loadActiveFavourites();
      if (view.phase === "duel") state = { ...state, run: view.run };
      else {
        screen = "tag";
        engine = null;
        snapshot = null;
      }
    },

    // Discord Dec 19 #19 (Dutch, Dec 16): an Exodia, Final Countdown or Destiny Board win in Draft or Ultimate Collector plays
    // the same result window as Tag Duels, so the player who lost sees why (LP never moved and the room just went on).
    onDuel: (board, cues) => {
      tagDuelQueue = tagDuelQueue
        .catch(() => {})
        .then(async () => {
          if (tagUI !== owner || !owner.alive) return;
          if (!board.finished) tagFinalePlayed = false;
          await showTagDuel(board, cues, owner);
          if (
            isCardWin(board.finished) &&
            !tagFinalePlayed &&
            tagUI === owner &&
            owner.alive
          ) {
            tagFinalePlayed = true;
            clearTimeout(aiTimer);
            removeActions();
            if (modal.open) modal.close();
            await playCardWin(board.finished);
          }
        });
      return tagDuelQueue;
    },

    onExit: async () => {
      if (tagUI !== owner) return;
      clearTimeout(aiTimer);
      tagUI = null;
      engine = null;
      snapshot = null;
      await command("init");
      tagOffline = null;
      screen = "title";
      render();
    },
  });

  tagUI = owner;

  try {
    await owner.init();
  } catch (error) {
    owner.destroy();
    if (tagUI !== owner) return;
    tagUI = null;
    state = tagOffline;
    screen = "title";
    render();
    dialog("Ultimate Collector", `<p>${esc(error.message)}</p>`);
  }
}

// Spectating a full room (user, 2026-12-07): the room's own screen hands over to a read-only SpectateUI (spectate-ui.js).
async function openSpectator(spec) {
  const previous = tagUI;
  if (previous) {
    tagUI = null;
    previous.destroy?.();
  }
  clearTimeout(aiTimer);
  engine = null;
  snapshot = null;
  tagDuelQueue = Promise.resolve();
  if (!tagOffline) tagOffline = state;
  screen = "tag";

  const owner = new SpectateUI({
    root: app,
    content,
    backend: command,
    randomCards: {
      add: addDraftRandomCards,
      prepare: prepareEngine,
      draw: drawInBackground,
    },
    ...spec,

    onView: (view) => {
      if (tagUI !== owner) return;
      if (view.phase === "duel") {
        state = { ...state, run: view.run };
        return;
      }
      document
        .querySelectorAll(
          ".float-lp,.float-coins,.moving-card,.attack-beam,.duel-cue,.coin-toss,.dice-toss",
        )
        .forEach((el) => el.remove());
      screen = "tag";
      engine = null;
      snapshot = null;
      track("characters");
      render();
    },

    onDuel: (board, cues) => {
      tagDuelQueue = tagDuelQueue
        .catch(() => {})
        .then(() => {
          if (tagUI === owner && owner.alive)
            return showTagDuel(board, cues, owner);
        });
      return tagDuelQueue;
    },

    onExit: async () => {
      if (tagUI !== owner) return;
      clearTimeout(aiTimer);
      tagUI = null;
      engine = null;
      snapshot = null;
      if (modal.open) modal.close();
      state = tagOffline || state;
      tagOffline = null;
      await command("init");
      screen = "title";
      render();
    },
  });

  tagUI = owner;
  render();
  void owner.init().catch(() => {});
}

// Opens the Tag Duel online lobby: connects the room client (TagUI), wires its callbacks and shows the room screen.
async function openTag() {
  tagCloudPhase = null;

  if (tagUI) return;
  tagOffline = state;
  screen = "tag";
  track("characters");

  if (desktopToken) {
    document.title = "YGO Rogue Tag " + desktopToken.slice(0, 12);
    const initial = await desktopRPC("bootstrap");
    state = { ...state, profile: initial.profile };
  }

  tagUI = new TagUI({
    variants: selectedVariants,
    askCopycat: (run) => askCopycat(run),
    onSpectate: (spec) => openSpectator(spec),
    spinOff,
    onRunMark: keepRunMark,
    randomCards: {
      add: addDraftRandomCards,
      prepare: prepareEngine,
      draw: drawInBackground,
    },
    sleeve: () => chosenSleeve(state.settings, state.profile, content),
    sound: duelSound,
    tickSound: slotTickSound,
    stopTick: () => slotTick.pause(),
    root: app,
    content,
    profile: state.profile,
    backend: desktopToken ? desktopRPC : command,
    image,
    inspect,
    inspectPack,
    dialog,
    showRewards: showVictoryReceipt,
    showScorecard: () => action("scorecard"),
    openPacks: presentPacks,
    onGoldenCards: offerGoldenCards,
    onRelicChoices: offerRelicChoices,

    onView: (view) => {
      sendSavedTagMarks(view);
      const duelEnded = tagCloudPhase === "duel" && view.phase !== "duel";
      tagCloudPhase = view.phase;
      if (duelEnded)
        void command("tag-profile", view.profile)
          .then(() => persist(true))
          .then(() => deviceBackup.checkpoint())
          .catch((error) => console.warn("Post-duel backup:", error.message));
      observeTagStats(view);
      state = { ...state, run: view.run, profile: view.profile };
      closeStaleTypeChoice(modal, view.run);
      rewardPresentation?.refresh();
      track(
        view.phase === "duel"
          ? activeSummonMusic() ||
              (view.duel?.mode === "pvp"
                ? "champion"
                : ((view.run.round || 0) + 1) % 3 === 0
                  ? "boss"
                  : "duel")
          : view.phase === "shop"
            ? "shop"
            : view.phase === "complete"
              ? "victory"
              : view.phase === "gameover"
                ? "defeat"
                : view.phase === "draft"
                  ? "draft"
                  : "characters",
      );
      if (view.phase !== "duel") {
        document
          .querySelectorAll(
            ".float-lp,.float-coins,.victory-settlement,.moving-card,.attack-beam,.duel-cue,.coin-toss,.dice-toss",
          )
          .forEach((el) => el.remove());
        screen = "tag";
        engine = null;
        snapshot = null;
        if (desktopToken) desktopRPC("native-stop").catch(console.error);
      }
    },

    onDuel: (board, cues) => {
      tagDuelQueue = tagDuelQueue
        .then(async () => {
          if (!board.finished) tagFinalePlayed = false;
          await showTagDuel(board, cues);
          if (isCardWin(board.finished) && !tagFinalePlayed) {
            tagFinalePlayed = true;
            clearTimeout(aiTimer);
            removeActions();
            if (modal.open) modal.close();
            await playCardWin(board.finished);
          }
        })
        .catch((error) => toast(error.message));
      return tagDuelQueue;
    },

    onStatus: (state, detail) => {
      if (screen !== "duel") return;
      tagConnectionBanner();
      if (state === "error" && detail) toast(detail);
    },

    onBack: async (profile) => {
      clearTimeout(aiTimer);
      engine = null;
      snapshot = null;
      screen = "tag";
      busy = false;
      state = { ...tagOffline, profile };
      if (modal.open) modal.close();
      if (desktopToken) await desktopRPC("native-stop");
      track("characters");
    },

    // Leaving a Tag room uploads the cloud save at once (user, 2026-11-29), so the host's Tag save slots (tag-run-N.json,
    // part of the saves folder like every other file) reach the cloud. Only with cloud save on; deviceBackup checks that.
    onExit: async () => {
      const profile = tagUI.profile;
      tagUI = null;
      engine = null;
      snapshot = null;
      state = tagOffline;
      tagOffline = null;
      await (desktopToken ? desktopRPC : command)("tag-profile", profile);
      state.profile = profile;
      screen = "title";
      if (!desktopToken)
        void persist(true)
          .then(() => deviceBackup.checkpoint())
          .catch((error) => console.warn("Tag exit backup:", error.message));
      if (desktopToken) {
        window.suspendAudio();
        await desktopRPC("native-stop");
        await desktopRPC("desktop-exit");
      } else render();
    },
  });

  // Saved decks' "Deck N saved/loaded." messages (deck-slots.js).
  tagUI.toast = toast;
  void tagUI.autoRejoin();
  if (new URLSearchParams(location.search).has("tagtest"))
    window.tagTest = {
      get ui() {
        return tagUI;
      },
      get snapshot() {
        return snapshot;
      },
      get engine() {
        return engine;
      },
    };
}

// PvP duels (online Draft, Ultimate Collector, Tag's final duel between partners) get no relic numbers from the host, so
// the relic ATK/DEF forecasts under a card's stats were missing there (Deds, Teq, Discord 2026-11-28). Both sides' relics
// are in this player's view: theirs (side 0) and the opponent's (side 1), as the solo campaign's passives.ai_modifiers.
function pvpStatModifiers(view) {
  const run = view?.run;
  if (!run) return null;
  // known: relics this client has data for; rows: their artifactInfo with the key, as statRelics expects.
  const known = (key) => !!content.artifactInfo[key],
    rows = (list) =>
      list.map((key) => ({ ...content.artifactInfo[key], key: key }));
  const mine = (run.artifacts || []).filter(known),
    theirs = (
      run.opponent_relics ||
      view.finale?.picks?.[1 - (view.seat ?? 0)] ||
      []
    ).filter(known);
  return {
    statRelics: [rows(mine), rows(theirs)],
    activeRelics: [mine, theirs],
    activeCurses: [],
    challengeLevel: 0,
    spellTrapZones: mine.includes("cursed_narrow_gate") ? 3 : 5,
    enemyAttack: 0,
  };
}
// The versus card of a Tag Duel that just began; null once it was shown, and for the rooms without one.
function tagVersusCard(board, owner) {
  if (owner.isCollector || (board.tag.responseNumber || 0) !== 0) return null;
  const { run, characters, opponents } = owner.view,
    key = JSON.stringify([run.round, opponents]);
  if (owner.introKey === key) return null;
  owner.introKey = key;
  resetChainMode();
  return openDuelCard({
    players: characters.map((id) => content.characters[id]),
    opponents: opponents
      .filter((id) => id != null)
      .map((id) => content.characters[id]),
    lp: board.lp,
    label: duelLabel(run),
    entrance: true,
    sound: duelSound,
    active: () => tagUI === owner && owner.alive,
  });
}
// Draws one step of an online (or watched) duel from the room's snapshot `board` and plays its cues; `owner` is the room UI that must still be current.
async function showTagDuel(board, cues, owner = tagUI) {
  if (!owner || tagUI !== owner || owner.view?.phase !== "duel") return;
  const card = tagVersusCard(board, owner);
  try {
    if (card) {
      // The card database loads while the card is up.
      if (!engine?.tagFacade) await loadEngineData();
      await card.ready();
      if (tagUI !== owner || owner.view?.phase !== "duel") return;
    }
    await drawTagDuel(board, cues, owner, card);
  } finally {
    card?.remove();
  }
}
// showTagDuel's drawing; `card` is the versus card still lying over the page, or null.
async function drawTagDuel(board, cues, owner, card) {
  const resumedPresentation =
    !engine?.tagFacade && (board.tag.responseNumber || 0) > 0 && !cues.length;
  // The cues play over the board the player was looking at, as in a solo duel; only a duel's first step is drawn before
  // them. Drawn first, a played card had already left the hand: a dragged one flew back there, and every flight started
  // from the middle of the hand (user, 2026-12-30).
  const drawFirst =
    !!card || !engine?.tagFacade || !document.querySelector(".duel");
  snapshot = board;
  screen = "duel";
  duelEnding = false;
  track(screenMusic());

  if (!engine?.tagFacade) {
    engine = Object.create(MobileDuel.prototype);
    engine.tagFacade = true;
    engine.cards = new Map(
      [...content.cards, ...content.tokenCards].map((cardInfo) => [
        cardInfo.id,
        cardInfo,
      ]),
    );
    const facade = engine,
      data = await loadEngineData();
    if (tagUI !== owner || engine !== facade || owner.view?.phase !== "duel")
      return;
    engine.data = data;
    for (const cardData of Object.values(engine.data))
      cardData.race = BigInt(cardData.race);
    engine.query = (player, loc) => {
      const side = snapshot.players[player];
      return loc === L.EXTRA
        ? side.extraCards || []
        : side[
            {
              [L.HAND]: "hand",
              [L.MZONE]: "monsters",
              [L.SZONE]: "spells",
              [L.GRAVE]: "grave",
              [L.REMOVED]: "banished",
            }[loc]
          ] || [];
    };
    engine.core = {
      duelQueryCount: (_, player, loc) =>
        loc === L.DECK
          ? snapshot.players[player].deck
          : loc === L.EXTRA
            ? snapshot.players[player].extra
            : engine.query(player, loc).length,
    };
    engine.destroy = () => {};
  }

  engine.presentationDuel = board.tag.presentationDuel;
  Object.assign(engine, board.tag.ui, {
    pending: board.pending,
    visuals: cues,
    turn: board.turn,
    phase: board.phase,
    player: board.player,
    lp: board.lp,
  });
  if (board.tag.pvp && !engine.aiModifiers)
    engine.aiModifiers = pvpStatModifiers(owner.view);
  if (drawFirst) renderDuel();
  await card?.close();

  if (resumedPresentation) await updateCoinMilestones(true);
  await playDuelCues(board.player === 0, !drawFirst);
  if (tagUI !== owner || owner.view?.phase !== "duel") return;
  renderDuel();
  if (board.finished && !engine.polishFinished && !owner.spectating) {
    engine.polishFinished = true;
    await duelFinish(board.finished.player, board.finished.reason);
  }
  tagConnectionBanner();
  scheduleAI();
}

// Shows or hides the "connection lost" banner while an online duel is on screen.
function tagConnectionBanner() {
  if (screen === "duel" && tagUI?.netStatus)
    showNetStatus(() =>
      screen === "duel" && tagUI?.netStatus ? tagUI.netStatus() : null,
    );
  else hideNetStatus();
}

// Watch CPU duel and Run History replays on the duel screen (watch-duel.js; user, 2026-12-10: "make it look like a normal
// singleplayer game when it comes to the animations and movements of things"). The viewer keeps its engine and playback.
// While it plays, a stand-in for the room screen (tagUI, read-only like a spectator's) lets showTagDuel draw each step
// and play its cues: summons, attacks, card moves, LP bursts and chains, as in a solo duel. A playback bar sits on top.
const watchPresenter = (() => {
  let owner = null,
    added = [],
    savedRun = null,
    bar = null;
  // Duelist names for the playback bar ('CPU' when unknown).
  const names = (ids) => ids.map((id) => content.characters[id]?.name || "CPU");
  // A watched Tag tournament duel (cpu-viewer.js tagIds, Dec 14): each team's active duelist is the one on screen.
  const shownIds = (viewer) =>
    viewer.tagIds && viewer.engine?.activeSeats
      ? [0, 1].map((p) => viewer.actorId(p))
      : viewer.characters;
  // Turns the duel screen into the viewer: borrows missing duelists, keeps the real run aside and installs a read-only
  // room stand-in (tagUI) with a placeholder run. False when a duelist is unknown.
  function enter(viewer) {
    const ids = [...viewer.characters];
    for (const id of viewer.tagIds?.flat() || [])
      if (!ids.includes(id)) ids.push(id);
    // Watch CPU duel opponents (cpuWatchOpponents) may be missing from the roster; the duel screen looks duelists up there.
    for (const id of ids)
      if (!content.characters[id] && viewer.content.characters[id]) {
        content.characters[id] = viewer.content.characters[id];
        added.push(id);
      }
    if (ids.some((id) => !content.characters[id])) return false;
    clearTimeout(aiTimer);
    if (modal.open) modal.close();
    savedRun = state.run;
    const run = {
      character: viewer.characters[0],
      opponent: viewer.characters[1],
      pool: [],
      selected: [],
      artifacts: [],
      opponent_relics: [],
      curses: [],
      challenge_level: 0,
      lp: 8000,
      gold: 0,
      round: 1,
      stats: {},
      duel: { id: "watch" },
    };
    owner = {
      viewer,
      watching: true,
      spectating: true,
      isCollector: true,
      alive: true,
      key: "watch-" + Date.now(),
      view: {
        phase: "duel",
        spectating: true,
        characters: ids,
        modifiers: [],
        run,
      },
      session: {
        connected: false,
        code: "",
        seat: -1,
        request: async () => {
          throw Error("You are watching this duel.");
        },
        get duelReady() {
          return false;
        },
      },
      action: (name) =>
        name === "exit" || name === "back" ? viewer.leavePlayback() : undefined,
      render() {},
      destroy() {},
      revealHold: () =>
        viewer.paused ? null : watchDelay(viewer.speed) * 2 + 1200,
    };
    tagUI = owner;
    state = { ...state, run };
    engine = null;
    snapshot = null;
    tagDuelQueue = Promise.resolve();
    return true;
  }
  // Playback bar status: error, winner or tie, end of a recording, or the turn and whose it is.
  function status(viewer) {
    const duelState = viewer.state,
      who = viewer.tagIds
        ? viewer.tagNames().map((team) => team.join(" & "))
        : names(viewer.characters);
    if (viewer.error) return viewer.error;
    // A tournament's turn limit (cpu-tournament.js turnLimitResult, user Dec 12) says why the duel stopped.
    if (duelState.finished?.turnLimit)
      return duelState.finished.player < 2
        ? `${who[duelState.finished.player]} wins on LP at the turn limit.`
        : "Equal LP at the turn limit: a draw.";
    if (duelState.finished)
      return duelState.finished.player < 2
        ? who[duelState.finished.player] + " wins"
        : "Tie";
    if (viewer.done?.()) return "End of recording";
    return `Turn ${duelState.turn} · ${who[duelState.player] ?? ""}`;
  }
  // Creates the playback bar (#watch-bar) once, docks it and redraws its controls.
  function drawBar(viewer) {
    if (!owner || owner.viewer !== viewer) return;
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "watch-bar";
      bar.className = "watch-bar";
      bar.addEventListener("click", (e) => {
        const b = e.target.closest("[data-cpu]");
        if (!b || !owner) return;
        e.preventDefault();
        e.stopPropagation();
        const current = owner.viewer;
        Promise.resolve(current.action(b.dataset.cpu, b)).catch((error) => {
          current.paused = true;
          current.error = error.message;
          current.render();
        });
      });
      bar.addEventListener("pointerdown", (e) => {
        if (e.target.matches("select")) clearTimeout(owner?.viewer.timer);
      });
      bar.addEventListener("change", (e) => {
        if (!e.target.matches("[data-watch-speed]") || !owner) return;
        const current = owner.viewer;
        current.speed = Number(e.target.value);
        current.schedule();
      });
      document.body.append(bar);
    }
    // Wide screens: in the side panel's free lower part, clear of the LP bars; phones: over the board's top.
    const side = document.querySelector(".duel .inspection"),
      rect = side?.offsetParent ? side.getBoundingClientRect() : null,
      docked = !!rect && rect.width >= 150 && rect.height >= 300;
    bar.classList.toggle("docked", docked);
    bar.style.setProperty("--watch-left", docked ? rect.left + "px" : "");
    bar.style.setProperty("--watch-width", docked ? rect.width + "px" : "");
    const duelState = viewer.state,
      replay = typeof viewer.done === "function",
      finished = !!duelState.finished || !!viewer.done?.() || !!viewer.error;
    const html = watchBarMarkup({
      paused: viewer.paused,
      finished,
      status: status(viewer),
      speed: viewer.speed,
      reveal: !!viewer.reveal,
      canBack: !!viewer.decisions?.length,
      canFlag: replay ? !!viewer.onFlag : !!viewer.options.flag,
      replay,
      extra: viewer.modifiersMarkup?.() || "",
      bracket: !!viewer.match,
      skip: viewer.match ? viewer.skipLabel?.() : "",
    });
    // Redrawn only when something changed, and never under an open speed list (it would close before a pick).
    if (html === bar.dataset.drawn) return;
    if (document.activeElement?.matches?.("#watch-bar select")) {
      const statusText = bar.querySelector(".watch-status");
      if (statusText) statusText.textContent = status(viewer);
      return;
    }
    bar.innerHTML = html;
    bar.dataset.drawn = html;
  }
  return {
    delay: watchDelay,
    active: (viewer) => !!owner && owner.viewer === viewer && tagUI === owner,
    show(viewer, cues) {
      if (!viewer.state || !viewer.engine) return Promise.resolve();
      if (
        !(owner && owner.viewer === viewer && tagUI === owner) &&
        !enter(viewer)
      )
        return Promise.resolve();
      const room = owner,
        ids = shownIds(viewer);
      if (viewer.tagIds && state.run) {
        state.run.character = ids[0];
        state.run.opponent = ids[1];
      }
      const board = watchSnapshot(viewer.engine, viewer.state, {
        reveal: !!viewer.reveal,
        key: room.key,
        responseNumber: viewer.decisions?.length || 0,
        names: names(ids),
        tag: viewer.tagIds
          ? {
              names: viewer.tagNames(),
              activeSeats: viewer.engine.activeSeats || [0, 0],
            }
          : null,
      });
      // 10x skims: the board jumps to each step without its animations.
      const shown = watchFast(viewer.speed)
        ? []
        : watchCues(cues, !!viewer.reveal);
      tagDuelQueue = tagDuelQueue
        .catch(() => {})
        .then(() => {
          if (tagUI === room && room.alive)
            return showTagDuel(board, shown, room);
        })
        .catch((error) => console.warn("Watched duel:", error.message))
        .then(() => {
          if (tagUI === room) drawBar(viewer);
        });
      drawBar(viewer);
      return tagDuelQueue;
    },
    leave() {
      const room = owner;
      if (!room) return;
      owner = null;
      room.alive = false;
      if (tagUI === room) tagUI = null;
      bar?.remove();
      bar = null;
      if (modal.open) modal.close();
      document
        .querySelectorAll(
          ".float-lp,.float-coins,.moving-card,.attack-beam,.duel-cue,.coin-toss,.dice-toss",
        )
        .forEach((el) => el.remove());
      clearTimeout(aiTimer);
      engine = null;
      snapshot = null;
      tagDuelQueue = Promise.resolve();
      for (const id of added) delete content.characters[id];
      added = [];
      state = { ...state, run: savedRun };
      savedRun = null;
      screen = "cpu";
    },
  };
})();

let cpuViewer = null;

// Shadow Betting minigame (idle-bets.js; "Duel Bets" in code), unlocked by losing an Opening Duel (user, 2026-11-29).
// Music: a 30-track rotation of the game's livelier soundtrack; while the cheer bar is full, the "Minigame" track, which
// fades back to the rotation 3 s after the bar runs out unless it fills again.
let duelBets = null,
  duelBetsFrenzy = false,
  duelBetsFrenzyStop = 0;
const DUEL_BETS_ROTATION = [
  "ygo-tf3-08",
  "ygo-tf3-15",
  "ygo-tf3-17",
  "ygo-tf3-18",
  "ygo-tf3-22",
  "ygo-tf3-23",
  "ygo-tf3-27",
  "ygo-tf3-29",
  "ygo-tf3-30",
  "ygo-tf3-31",
  "ygo-tf3-33",
  "ygo-tf3-36",
  "ygo-tf3-39",
  "ygo-tf3-40",
  "ygo-tf3-42",
  "ygo-tf3-45",
  "ygo-wc11-06",
  "ygo-wc11-07",
  "ygo-wc11-08",
  "ygo-wc11-09",
  "ygo-wc11-10",
  "ygo-wc11-11",
  "ygo-wc11-12",
  "ygo-wc11-13",
  "ygo-wc11-14",
  "ygo-wc11-15",
  "ygo-wc11-16",
  "ygo-wc11-17",
  "ygo-wc11-44",
  "ygo-wc11-45",
];
// The Shadow Betting music playlist, built from the soundtrack tracks that exist.
function duelBetsMusic() {
  const have = new Set((content?.soundtrack || []).map((track) => track.id));
  if (!playlists["duel-bets"]) {
    const list = DUEL_BETS_ROTATION.filter((id) => have.has(id));
    if (list.length) playlists["duel-bets"] = list;
  }
  if (duelBetsFrenzy && have.has("ygo-tf3-35")) {
    playlists["duel-bets-frenzy"] ??= ["ygo-tf3-35"];
    return "duel-bets-frenzy";
  }
  return playlists["duel-bets"] ? "duel-bets" : "draft";
}
// Starts or stops the crowd-cheer music/applause of Shadow Betting.
function duelBetsCheer(cheering) {
  clearTimeout(duelBetsFrenzyStop);
  if (cheering) {
    if (!duelBetsFrenzy) {
      duelBetsFrenzy = true;
      track(screenMusic());
    }
    return;
  }
  duelBetsFrenzyStop = setTimeout(() => {
    duelBetsFrenzy = false;
    if (screen === "duel-bets") track(screenMusic());
  }, 3000);
}
// Shadow Betting's Volume settings are the game's own (user, 2026-11-29: sound settings on all versions): Music, Sound
// Effects, and Mute (Master Volume 0; unmuting brings the previous level back).
function duelBetsAudio() {
  let saveTimer = 0;
  // Saves the settings 400 ms after the last change.
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(
      () => void command("settings", state.settings).catch(() => {}),
      400,
    );
  };
  return {
    get: (key) =>
      key === "mute" ? !(state.settings.master ?? 100) : state.settings[key],
    set(key, value) {
      const settings = state.settings;
      if (key === "mute") {
        if (value) {
          if (settings.master ?? 100)
            try {
              localStorage.setItem(
                "ygo-duel-bets-unmute",
                String(settings.master ?? 100),
              );
            } catch {}
          settings.master = 0;
        } else
          settings.master =
            Number(localStorage.getItem("ygo-duel-bets-unmute")) || 100;
      } else settings[key] = Math.max(0, Math.min(100, Number(value) || 0));
      track(screenMusic());
      save();
    },
  };
}
// Every minute in Shadow Betting the game saves; every SB_CLOUD_EVERY_MINUTES it also uploads the cloud save, which carries
// the minigame's save (device-backup.js EXTRAS), and syncs linked devices (user, 2026-12-25, to cut the Cloudflare bill;
// was every minute). Leaving Shadow Betting or hiding the page uploads too. Nothing is sent when nothing changed (the
// backup client compares fingerprints) or when cloud save is off.
const SB_CLOUD_EVERY_MINUTES = 10;
let duelBetsMinutes = 0;
function duelBetsCloud() {
  if (++duelBetsMinutes % SB_CLOUD_EVERY_MINUTES) {
    void persist().catch(() => {});
    return;
  }
  void persist(true)
    .then(() => deviceBackup.checkpoint())
    .catch(() => {});
  void sbLinkSync({ adopt: null });
}
// Destiny Duels in the Free Duel screen (user, 2026-11-30 hotfix): Shadow Betting hands over its two duelists, their decks for
// that tier and their upgrades; when the duel ends Shadow Betting reopens and settles the bet (idle-bets.js settleDestiny).
function startDestinyDuel({
  characters,
  decks,
  passives = "",
  lp = [8000, 8000],
  record,
  perf = false,
  fps = 0,
}) {
  duelBets = null;
  clearTimeout(duelBetsFrenzyStop);
  duelBetsFrenzy = false;
  return startSandbox({
    characters,
    decks,
    relics: [[], []],
    destiny: { passives, lp, record, perf: !!perf, fps: Number(fps) || 0 },
  });
}
// Shadow Betting's Performance mode (its own setting, user 2026-12-01) in a Destiny Duel: like the game's Performance Mode
// (lite motion, simple background) with every visual effect off, for that duel only. Nothing is written to the game's settings
// (state.settings.performanceMode and effectsOff stay as they are); leaving the duel puts the player's own choices back. Kept:
// the attack arrow (drawPendingAttack) and the activated card's cue, which are not optional effects.
function destinyPerfOn() {
  try {
    return !!sandbox?.setup?.destiny?.perf;
  } catch {
    return false;
  }
}
// Applies or lifts the temporary Performance mode of a Destiny Duel (see destinyPerfOn) and tells the background to redraw.
function syncDestinyPerf() {
  setForcedEffectsOff(destinyPerfOn() ? PERFORMANCE_OFF : null);
  document.dispatchEvent(new Event("duel-background-change"));
  // Shadow Betting's FPS Cap (its own setting) holds for its Destiny Duel; otherwise the game's own cap (Settings › Display).
  let fps = 0;
  try {
    fps = Number(sandbox?.setup?.destiny?.fps) || 0;
  } catch {}
  globalThis.frameCap?.set?.(fps || state?.settings?.fpsCap || 120);
}
// Opens the Shadow Betting minigame screen (idle-bets.js); `extra` carries options such as returning from a Destiny Duel.
async function openDuelBets(extra = {}) {
  if (duelBets && screen === "duel-bets") return;
  screen = "duel-bets";
  clearTimeout(aiTimer);
  duelBetsFrenzy = false;
  track(screenMusic());
  const hasBundledCPUDecks =
    Object.keys(content.cpuWatchDecks || {}).length > 0 &&
    Object.keys(content.cpuWatchOpponents || {}).length > 0;
  const catalog = hasBundledCPUDecks
    ? {
        cpuWatchDecks: content.cpuWatchDecks,
        cpuWatchOpponents: content.cpuWatchOpponents,
      }
    : await command("cpu-catalog");
  if (screen !== "duel-bets") return;
  if (!SB_MODE && !extra.destinyResult && deviceSync.link) {
    let gate = true;
    await Promise.race([
      sbLinkSync({ adopt: () => gate && !duelBets }),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
    gate = false;
    if (screen !== "duel-bets") return;
  }
  const { DuelBets } = await import("./src/idle-bets/idle-bets.js");
  if (screen !== "duel-bets") return;
  // debug: Infinite money in Shadow Betting's Settings while the secret cheat mode is on (user, 2026-12-01). onLifetime: the
  // Solid Gold card sleeve (100T earned in Shadow Betting, sleeve_progress.shadow_betting); the standalone has no sleeves.
  duelBets = new DuelBets({
    root: app,
    content,
    catalog,
    volume: () => (state.settings.sound || 0) / 100,
    audio: duelBetsAudio(),
    onMinute: duelBetsCloud,
    language: currentLanguage,
    onFrenzy: duelBetsCheer,
    onDestinyDuel: startDestinyDuel,
    debug: !!state.profile?.cheat_mode,
    onLifetime: SB_MODE
      ? null
      : (lifetime) => command("sleeve-shadow-betting", { lifetime }),
    ...(SB_MODE
      ? {
          ...standaloneOptions({ LANGUAGES, setLanguage, currentLanguage }),
          onFreeDuels: () => {
            duelBets = null;
            void openSandbox();
          },
        }
      : {}),
    ...extra,
    saveInfo: SB_MODE
      ? null
      : () => ({ cloud: deviceBackup.isEnabled(), linked: !!deviceSync.link }),
    onExit: SB_MODE
      ? null
      : () => {
          duelBets = null;
          clearTimeout(duelBetsFrenzyStop);
          duelBetsFrenzy = false;
          void persist(true)
            .then(() => deviceBackup.checkpoint())
            .catch(() => {});
          void sbLinkSync({ adopt: null });
          go("title");
        },
  });
}
// Opens the Watch CPU duel screen (cpu-viewer.js): pick duelists and decks, then watch them play.
async function openCPU() {
  screen = "cpu";
  clearTimeout(aiTimer);
  track("duel");

  const hasBundledCPUDecks =
    Object.keys(content.cpuWatchDecks || {}).length > 0 &&
    Object.keys(content.cpuWatchOpponents || {}).length > 0;
  const catalog = hasBundledCPUDecks
    ? {
        cpuWatchDecks: content.cpuWatchDecks,
        cpuWatchOpponents: content.cpuWatchOpponents,
      }
    : await command("cpu-catalog");
  if (screen !== "cpu") return;

  useSavedRandomCards();
  cpuViewer = new CPUViewer({
    root: app,
    content: { ...content, ...catalog },
    inspect,
    dialog,
    presenter: watchPresenter,
    prepareRandom: prepareSavedRandom,
    flag: (record, context) => {
      try {
        return openBehaviourReport(captureBehaviour(record, context));
      } catch (e) {
        dialog("Send a Flag", `<p>${esc(e.message)}</p>`);
      }
    },
    onExit: async () => {
      cpuViewer = null;
      if (desktopToken) {
        window.suspendAudio();
        await desktopRPC("desktop-exit");
      } else go("title");
    },
  });
}

// Collection › Packs: packs holding cards of a Support theme or a Type (pack-summary.js packFilterCount), most first.
const PACK_FILTER_LABELS = {
  "card draw": "Draw cards",
  "removal and control": "Removal and control",
};
// 50K survey, Dec 10: a shop pack shows how many of your ★ cards it holds, as the pack's own window already does.
// Counted once per pack until a mark changes.
let packStarCache = { key: "", counts: new Map() };
function packStarBadge(pid) {
  const run = tagUI?.view?.run || state.run,
    key = cardMarkVersion(run);
  if (!key) return "";
  if (packStarCache.key !== key) packStarCache = { key, counts: new Map() };
  let n = packStarCache.counts.get(pid);
  if (n === undefined) {
    const p = (content.packs || []).find((x) => x.id === pid);
    n = 0;
    for (const id of new Set([...(p?.common || []), ...(p?.rare || [])]))
      if (cardMark(run, id) === 1) n++;
    packStarCache.counts.set(pid, n);
  }
  return n
    ? `<span class="shop-pack-stars" title="Your ★ cards in this pack" aria-label="${n} of your ★ cards in this pack"><b>★</b>${n}</span>`
    : "";
}
// The theme and type drop-downs that filter the cards of a pack in the Collection.
function packCardsFilter() {
  const { themes, types } = packFilterOptions(content),
    opt = (value, label) =>
      `<option value="${esc(value)}" ${value === collectionPackCards ? "selected" : ""}>${esc(label)}</option>`;
  return `<label>Cards<select data-collection-filter="pack-cards">${opt("", "Any card")}<optgroup label="${esc(tr("Support"))}">${themes.map((x) => opt("theme:" + x, PACK_FILTER_LABELS[x] || x)).join("")}</optgroup><optgroup label="${esc(tr("Monster Type"))}">${types.map((x) => opt("race:" + x, x)).join("")}</optgroup></select></label>`;
}
// The Collection's filter definitions: [key, current value, option list].
function collectionFilters() {
  return [
    ["type", collectionType, ["All types", "Monster", "Spell", "Trap"]],
    [
      "attribute",
      collectionAttribute,
      [
        "All attributes",
        "EARTH",
        "WATER",
        "FIRE",
        "WIND",
        "LIGHT",
        "DARK",
        "DIVINE",
      ],
    ],
  ]
    .map(
      ([key, value, choices]) =>
        `<select data-collection-filter="${key}" aria-label="${key}">${choices.map((x) => `<option value="${x}" ${x === value ? "selected" : ""}>${x}</option>`).join("")}</select>`,
    )
    .join("");
}

// Collection filter drop-downs (type, attribute, ...).
document.addEventListener("change", (e) => {
  const key = e.target.dataset?.collectionFilter;
  if (!key) return;
  if (key === "type") collectionType = e.target.value;
  if (key === "attribute") collectionAttribute = e.target.value;
  if (key === "effect") collectionEffect = e.target.value;
  if (key === "registration") collectionRegistration = e.target.value;
  if (key === "pack-cards") collectionPackCards = e.target.value;
  renderCollection();
});

// Hover card over a booster (shop, Collection): the pack window's description and counts (user, Dec 23).
function boosterDescriptionHtml(pack) {
  return packDetailsHtml(
    packTermCounts(content, pack.id),
    packDescription(pack),
  );
}

// `filter`: the Collection › Packs "Cards" filter ("theme:Equip Spells"), so the window opens on those cards.
// Cards in one pack: 9, or a mod pack's own size (packs.json cards_per_pack, or the counts of its slots; mod_shop.py).
const packCardCount = (pid) => {
  const pack = (content.packs || []).find((x) => x.id === pid);
  return pack?.slots?.length
    ? pack.slots.reduce(
        (total, slot) => total + Math.max(1, Number(slot.count) || 1),
        0,
      )
    : Number(pack?.cards_per_pack) || 9;
};
// Shop category card lists (the dev's #Glossary idea, approved by the user 2026-12-09): the SHOP BOOST row on an opponent
// (solo and Tag) lists every card that category can put on the shop's featured shelf: shop_rewards.category_cards, the
// pool restock() draws it from. Cards only, on purpose: the window never says which relics a category favours or how
// anything is weighted (SECRET: shop_rewards.CATEGORY_RELICS / CATEGORY_TIERS). Built when opened, 80 cards at a time.
async function inspectShopCategory(key, label) {
  if (!key) return;
  dialog(
    label || key,
    `<p class="pack-summary">Every card this shop boost can feature in the shop.</p><section data-category-cards><p>Loading cards…</p></section>`,
  );
  const panel = modal.querySelector("[data-category-cards]");
  try {
    const ids = await command("category-cards", key);
    if (!panel.isConnected) return;
    const entries = (Array.isArray(ids) ? ids : [])
      .filter((id) => card(id))
      .map((id) => ({ id }));
    const unregistered = entries.filter((x) => !registeredCard(x.id)).length;
    panel.innerHTML = `<label>Sort by <select data-category-sort><option value="frame">Card frame</option><option value="name">Name</option><option value="unregistered">Unregistered first</option></select></label>${packSearchInput()}<small class="muted pack-registration-count">${unregistered} / ${entries.length} cards unregistered</small><div class="cardgrid"></div><button data-category-more>Show more</button>`;
    const select = panel.querySelector("select"),
      grid = panel.querySelector(".cardgrid"),
      more = panel.querySelector("[data-category-more]"),
      auto = autoMore(more, { closeOn: modal });
    let shown = 80,
      query = "";
    // Shows the first `shown` cards in the chosen order; More adds 80. Dec 24: the search box filters the whole list
    // before it is cut to `shown`, as in the pack window.
    const draw = () => {
      const list = filterPackEntries(entries, card, {
          query,
          matchesQuery: cardMatchesQuery,
        }),
        sorted = sortPackCards(list, select.value, card, registeredCard);
      grid.innerHTML = sorted.length
        ? sorted
            .slice(0, shown)
            .map(
              (x) =>
                `<button class="cardbtn" data-preview="${x.id}" data-inspect="${x.id}" aria-label="${esc(card(x.id)?.name || "Card")}"><img draggable="false" loading="lazy" src="${image(x.id)}" alt="${esc(card(x.id)?.name || "Card")}"></button>`,
            )
            .join("")
        : '<p class="muted pack-term-empty">No cards.</p>';
      more.hidden = shown >= sorted.length;
      auto.sync();
    };
    select.addEventListener("change", () => {
      shown = 80;
      draw();
    });
    more.addEventListener("click", () => {
      shown += 80;
      draw();
    });
    watchPackSearch(
      panel.querySelector("[data-pack-search]"),
      (text) => {
        query = text;
        shown = 80;
        draw();
      },
      () => panel.isConnected,
    );
    draw();
  } catch (error) {
    if (panel.isConnected)
      panel.textContent = "Could not load the cards: " + error.message;
  }
}
// The SHOP BOOST row is a div (it holds the relic chip's button), so Enter and Space open it from the keyboard too.
window.addEventListener("keydown", (e) => {
  if (
    ["Enter", " "].includes(e.key) &&
    e.target?.dataset?.do === "shop-category"
  ) {
    e.preventDefault();
    e.target.click();
  }
});
// Opens the pack inspection window: contents, odds and filter; randomized packs show their own summary.
async function inspectPack(pid, filter = "") {
  const pack = packInfo(pid);
  if (!pack) return;
  if (pack.randomized) {
    dialog(pack.name, `<p>${esc(RANDOM_PACK_TEXT)}</p>`);
    return;
  }

  loadActiveFavourites();
  dialog(
    pack.name,
    `<div class="pack-fav-row">${packFavouriteToggle(pid)}</div>${modLockText(state.profile, "pack", pid) ? `<p class="pack-summary mod-lock">${esc(modLockText(state.profile, "pack", pid))}</p>` : ""}<p class="pack-summary pack-details" data-no-i18n>${packDetailsHtml(packTermCounts(content, pid), packDescription(pack))}</p><section data-pack-inspection><p>Loading card odds…</p></section>`,
  );

  const panel = modal.querySelector("[data-pack-inspection]");
  // Summary links (CITYDRIVER, 2026-11-19): a Type, Attribute, archetype or Support theme shows only this pack's cards of
  // it; the same link again or ✕ shows them all. The matcher is built on the click, so opening the window costs nothing.
  const summary = modal.querySelector(".pack-summary");
  let termFilter = null,
    applyTerm = () => {};
  // Highlights the summary link of the active filter.
  const markTerms = () => {
    for (const x of summary.querySelectorAll("[data-pack-term]")) {
      const active =
        !!termFilter &&
        x.dataset.packTerm === termFilter.kind &&
        x.dataset.value === termFilter.value;
      x.classList.toggle("active", active);
      x.setAttribute("aria-pressed", String(active));
    }
  };
  // The window keeps its height while filtered (mobile.css), so the links don't jump under the finger as the list shrinks.
  const setTerm = (a) => {
    if (a && !termFilter)
      modal.style.setProperty(
        "--pack-term-height",
        Math.round(pageRect(modal).height) + "px",
      );
    termFilter =
      !a ||
      (termFilter &&
        termFilter.kind === a.dataset.packTerm &&
        termFilter.value === a.dataset.value)
        ? null
        : {
            kind: a.dataset.packTerm,
            value: a.dataset.value,
            label: a.getAttribute("aria-label") || a.textContent,
            match: packTermMatcher(
              content,
              a.dataset.packTerm,
              a.dataset.value,
            ),
          };
    markTerms();
    applyTerm();
  };
  summary.addEventListener("click", (e) => {
    const a = e.target.closest("[data-pack-term]");
    if (!a) return;
    e.preventDefault();
    setTerm(a);
  });
  const start = parsePackFilter(filter);
  if (start) {
    termFilter = {
      ...start,
      label: tr(PACK_FILTER_LABELS[start.value] || start.value),
      match: packTermMatcher(content, start.kind, start.value),
    };
    markTerms();
  }

  try {
    const entries = await command("pack-inspect", pid);
    if (!panel.isConnected) return;

    const unregistered = entries.filter((x) => !registeredCard(x.id)).length;
    // Booster scouting (CITYDRIVER, Discord 2026-11-27): ★-marked cards show their star here, and the window says how many
    // of them this booster holds.
    const markRun = tagUI?.view?.run || state.run,
      starred = (id) => cardMark(markRun, id) === 1,
      stars = entries.filter((x) => starred(x.id)).length;

    panel.innerHTML = `<label>Sort by <select data-pack-sort><option value="rarity">Rarity (rarest pulls first)</option><option value="frame">Card frame</option><option value="unregistered">Unregistered first</option></select></label>${packSearchInput()}<small class="muted pack-registration-count">${unregistered} / ${entries.length} cards unregistered · Odds per ${packCardCount(pid)}-card pack, rounded</small>${stars ? `<small class="pack-star-count" title="Your ★ cards in this pack"><b>★</b> <span>${stars}</span></small>` : ""}<div class="pack-term-filter" role="status" hidden></div><div class="cardgrid"></div><button data-pack-more>Show more</button>`;

    const select = panel.querySelector("select"),
      grid = panel.querySelector(".cardgrid"),
      more = panel.querySelector("[data-pack-more]"),
      chip = panel.querySelector(".pack-term-filter"),
      search = panel.querySelector("[data-pack-search]"),
      auto = autoMore(more, { closeOn: modal });
    let shown = 80,
      sorted = [],
      query = "";

    // The card grid: filtered by the summary link, sorted, the first `shown` cards; More adds 80.
    const draw = () => {
      // Dec 24: the search box filters the whole pack too (with the summary link), before the list is cut to `shown`.
      const list = filterPackEntries(entries, card, {
        match: termFilter?.match,
        query,
        matchesQuery: cardMatchesQuery,
      });
      chip.hidden = !termFilter;
      if (termFilter)
        chip.innerHTML = `<span data-no-i18n>${translateWith("Showing only {0}", `<b>${esc(termFilter.label)}</b>`)}</span> <small>${list.length} / ${entries.length}</small><button type="button" class="pack-term-clear" data-pack-term-clear aria-label="Clear filter" title="Clear filter">✕</button>`;
      sorted = sortPackCards(list, select.value, card, registeredCard);
      grid.innerHTML = sorted.length
        ? sorted
            .slice(0, shown)
            .map(
              (x) =>
                `<button class="cardbtn" data-preview="${x.id}" data-inspect="${x.id}" aria-label="${esc(card(x.id)?.name || "Card")} · ${x.locked ? "Locked" : formatPackChance(x.chance)}"><img draggable="false" loading="lazy" src="${image(x.id)}" alt="${esc(card(x.id)?.name || "Card")}">${starred(x.id) ? '<i class="card-mark yes pack-star" aria-hidden="true">★</i>' : ""}<span>${x.locked ? "Locked" : formatPackChance(x.chance)}</span></button>`,
            )
            .join("")
        : '<p class="muted pack-term-empty">No cards in this pack match.</p>';
      more.hidden = shown >= sorted.length;
      auto.sync();
    };

    select.addEventListener("change", () => {
      shown = 80;
      draw();
    });
    more.addEventListener("click", () => {
      shown += 80;
      draw();
    });
    // Dec 24: redraws 300 ms after the last letter, like the deck editor's box; only the grid is redrawn, so the box
    // keeps its focus and caret.
    watchPackSearch(
      search,
      (text) => {
        query = text;
        shown = 80;
        draw();
      },
      () => panel.isConnected,
    );
    chip.addEventListener("click", (e) => {
      if (!e.target.closest("[data-pack-term-clear]")) return;
      const back = summary.querySelector("[data-pack-term].active");
      setTerm(null);
      back?.focus();
    });
    applyTerm = () => {
      shown = 80;
      draw();
    };
    draw();
  } catch (error) {
    if (panel.isConnected)
      panel.textContent = "Could not load pack details: " + error.message;
  }
}

// With an id: that relic has no copy left working under Relic Seal. Without: every relic is negated (Level 2+, or one relic).
function relicNegated(id) {
  if (screen !== "duel" || !state.run?.curses?.includes("relic_seal"))
    return false;
  const left = unsealedArtifacts(state.run);
  return id == null ? !left.length : !left.includes(id);
}
// True in a duel when Relic Seal is active and only some relics are negated.
const relicSealPartial = () =>
  screen === "duel" &&
  !!state.run?.curses?.includes("relic_seal") &&
  !relicNegated();

// Once-per-Duel relics (user 2026-11-24, after Hoshigan on Discord: Boss Monster gave no sign): the first time one acts
// in a Duel its art shows big over the board (like a relic's own prompt) and its relic bar icon greys out until the Duel
// ends. Per engine.presentationDuel, since solo play reuses one MobileDuel.
const usedRelics = { duel: null, keys: new Set() };
// True for relics whose text says "once per Duel".
const onceRelic = (id) =>
  /\bonce per duel\b/i.test(content.artifacts?.[id]?.[2] || "");
// The set of once-per-Duel relics already used in this duel (reset when a new duel or engine starts).
function relicUsedSet() {
  const key = engine ? `${engine.presentationDuel}` : null;
  if (usedRelics.duel !== key || usedRelics.engine !== engine) {
    usedRelics.duel = key;
    usedRelics.engine = engine;
    usedRelics.keys = new Set();
  }
  return usedRelics.keys;
}
// True if that once-per-Duel relic has been used in this duel.
const relicUsed = (id) => screen === "duel" && relicUsedSet().has(id);
// Marks a once-per-Duel relic as used and greys its icon in the relic bar.
function markRelicUsed(id) {
  relicUsedSet().add(id);
  for (const el of document.querySelectorAll(
    `.active-relic-strip [data-relic="${CSS.escape(id)}"]`,
  )) {
    el.classList.add("used");
    el.setAttribute(
      "aria-label",
      `${content.artifacts[id]?.[0] || id}: Used this duel. ${content.artifacts[id]?.[2] || ""}`,
    );
  }
}
// A relic the player can activate right now glows pastel blue with a small badge and says so (user, 2026-12-08, after a
// Portuguese player on Discord). relic-usable.js reads the core's pending prompt; the glow changes only when it does.
const NO_RELICS = new Set();
// The relics that can act on the current prompt (for the relic bar glow); none outside a solo-style duel.
function relicsUsableNow() {
  if (screen !== "duel" || !engine || cpuViewer || lesson || tagUI?.spectating)
    return NO_RELICS;
  return usableRelicsCached(engine.pending, {
    owned: ownedRelics(),
    mirrorCopy: state.run?.mirror_copy || null,
    card,
    M,
    L,
  });
}
// The relic bar shown over the duel board: one icon per owned relic, with used and usable states.
function relicIndicatorMarkup() {
  const usable = relicsUsableNow();
  return `<div class="active-relic-strip" aria-label="Run relics">${ownedRelics()
    .map((id) => {
      const live = usable.has(id) && !relicNegated(id) && !relicUsed(id);
      return `<button data-do="relic-detail" data-relic="${id}" class="${relicNegated(id) ? "negated" : ""}${relicUsed(id) ? " used" : ""}${live ? " usable" : ""}"${live ? ' title="Can be activated now"' : ""} aria-label="${esc(content.artifacts[id]?.[0])}: ${relicNegated(id) ? "Negated this duel. " : ""}${relicUsed(id) ? "Used this duel. " : ""}${live ? `${esc(tr("Can be activated now"))}. ` : ""}${esc(content.artifacts[id]?.[2])}">${relicIconArt(content.artifactInfo[id].art)}${relicCountBadge(id)}${live ? '<span class="relic-usable-badge" aria-hidden="true"></span>' : ""}</button>`;
    })
    .join("")}</div>`;
}

// Line showing what the clock relic does right now (600 damage at first, 100 less for every 10 turns, then healing).
function clockStatus() {
  const turns = state.run?.clock_turns || 0,
    amount = 600 - 100 * Math.floor(turns / 10);
  return `<p class="muted">Now: ${amount > 0 ? `${amount} damage` : amount < 0 ? `heals ${-amount} LP` : "no effect"} · changes in ${10 - (turns % 10)} turns</p>`;
}
// A fused relic's pieces, shown only once the player has fused it (user, 2026-11-05); until then "???".
// In a run that has not fused it, the pieces owned are ticked "Owned" and the missing ones dimmed (user, 2026-12-15: shown
// on the fused relic's own window, not on the pieces').
function fusionMaterialMarkup(id) {
  const materials = content.fusionMaterials?.[id];
  if (!materials) return "";
  if (!(state.profile?.fused_relics || []).includes(id))
    return '<div class="fusion-material"><b>Fusion Material</b><p>???</p></div>';
  const art = (piece) => content.artifactInfo[piece]?.art,
    owned = (tagUI?.view?.run || state.run)?.artifacts,
    marks = !!owned && !owned.includes(id);
  // Unstable DNA (2026-11-21): pieces it always needs are listed first, then "Any 1 of:" the rest.
  // Each piece says what it does (CawsMeCal, Discord; user, 2026-12-28): a tap opens its effect, a mouse over it shows it in
  // the opponent screen's hover card (route-relic-hover.js).
  const item = (piece) =>
      `<li${marks ? (owned.includes(piece) ? ' class="owned"' : ' class="missing"') : ""}><details name="fusion-piece"><summary data-fusion-piece="${esc(piece)}">${art(piece) ? `<img src="${relicImage(art(piece))}" alt="" loading="lazy" decoding="async">` : ""}<span>${esc(content.artifacts[piece]?.[0] || piece)}</span>${marks && owned.includes(piece) ? "<i>Owned</i>" : ""}</summary><p>${esc(content.artifacts[piece]?.[2])}</p></details></li>`,
    need = materials.required || [],
    rest = materials.pieces.filter((piece) => !need.includes(piece)),
    any = materials.needed - need.length;
  return `<div class="fusion-material"><b>Fusion Material</b>${need.length ? `<ul>${need.map(item).join("")}</ul>` : ""}${any < rest.length ? `<small>Any ${any} of:</small>` : ""}<ul>${rest.map(item).join("")}</ul></div>`;
}
// A relic a mod locks behind an achievement (mod-unlocks.js) says so, with the achievement's text.
const relicInfoMarkup = (id) =>
  relicCard(content, id, {
    count: relicCopies(id),
    extra: fusionMaterialMarkup(id),
    status: esc(modLockText(state.profile, "relic", id)),
  });
// Fusion hints on piece relics (relic-inspect.js fusionHint): discovered fusions, and this run's (or Tag run's) relics.
setFusionState(() => ({
  found: state.profile?.fused_relics || [],
  owned: (tagUI?.view?.run || state.run)?.artifacts || null,
}));
setPureChaosText(() => (tagUI?.view?.run || state.run)?.pure_chaos?.text || "");
// Relic windows share relic-inspect.js (2026-11-11): one relic is a single card, the run's relics are an icon grid
// beside the picked relic's card.
const relicCopies = (id) =>
  (state.run?.artifacts || []).filter((x) => x === id).length;
// Relics that grow with the run's Ritual Summons show where they stand now (Discord, Nov 15: Ritual Scar's current ATK).
function ritualCountStatus(id) {
  const count = ritualScarCount(state.run),
    atk =
      id === "cursed_ritual_scar"
        ? 100 * count - 300
        : id === "grand_ritual_altar"
          ? 200 * count
          : null;
  return atk === null
    ? ""
    : `<small>Currently ${atk > 0 ? "+" : ""}${atk} ATK</small>`;
}
// Relic card markup for an owned relic, with a sell button (half price) unless allowSell is false.
function ownedRelicCard(id, allowSell = true) {
  const cursed = (state.run?.cursed_artifacts || []).includes(id),
    coins = Math.floor((content.artifacts[id]?.[1] || 0) / 2);
  return relicCard(content, id, {
    count: relicCopies(id),
    negated: relicNegated(id),
    status: relicNegated(id) ? "NEGATED THIS DUEL" : "",
    extra:
      fusionMaterialMarkup(id) +
      (id === "cursed_ominous_clock" ? clockStatus() : "") +
      (id === "magic_mirror" && state.run.mirror_copy
        ? `<small>Current copy: ${esc(content.artifacts[state.run.mirror_copy]?.[0] || "")}</small>`
        : "") +
      ritualCountStatus(id) +
      relicChoiceMarkup(id, state.run, content),
    action:
      allowSell && screen === "shop" && !cursed
        ? `<button class="sell-owned-relic" data-do="sell-relic" data-relic="${esc(id)}" aria-label="Sell ${esc(content.artifacts[id][0])} for ${coins} coins">Sell · ${coins} coins</button>`
        : "",
  });
}
// The run's relics, its challenge level and the Level 6 permanent curses. pick: the relic it opens on.
function relicLedgerMarkup(only = null, allowSell = true, pick = null) {
  if (only) return ownedRelicCard(only, allowSell);
  const run = state.run || {};
  return relicLedger(content, ownedRelics(), {
    curses:
      run.challenge_level >= 6
        ? permanentCurseEntries(content, run.persistent_curses, (key) =>
            curseDescription(content, key, run.challenge_level),
          )
        : [],
    intro: `Permanent run relics · ${relicNegated() ? "Relic Seal negates all duel effects until this duel ends." : relicSealPartial() ? "Relic Seal negates half of your relics until this duel ends." : "Effects apply when their listed conditions are met."}`,
    cards: (id) => ownedRelicCard(id, allowSell),
    counts: relicCopies,
    negated: relicNegated(),
    level: state.run ? (run.challenge_level ?? 0) : null,
    pick,
  });
}

// Each sentence is its own text run, so the interface languages translate them (prompt audit, 2026-11-18).
function liveCardDetails(code) {
  if (screen !== "duel" || !snapshot) return "";
  const rows = [];
  for (let player = 0; player < 2; player++)
    snapshot.players[player].monsters.forEach((monster, i) => {
      if (
        !monster ||
        monster.code !== code ||
        monster.masked || // Blindfold: your copy of the card must not tell you what they have (Dec 25)
        (player === 1 && !(monster.position & POS_FACEUP))
      )
        return;
      const base = card(code);
      const delta = monster.attack - Math.max(0, base.atk);
      const defenseDelta = monster.defense - Math.max(0, base.defense);
      const attacking =
        engine.pending?.player === player &&
        engine.pending?.type === M.SELECT_BATTLECMD;
      const available =
        attacking && engine.pending.attacks?.some((x) => x.sequence === i);
      rows.push(
        `<p class="live-stats">${player ? "Opponent" : "Your"} zone ${i + 1}: ATK ${statText(monster.attack)} (${signedStatText(delta)}) · DEF ${statText(monster.defense)} (${signedStatText(defenseDelta)}) versus printed stats.${monster.position & 12 ? " <span>Defense Position.</span>" : ""}${attacking ? (available ? " <span>Attack available.</span>" : " <span>Cannot declare an attack right now.</span>") : ""}${engine.battleProtected?.[1 - player] ? " <span>Opposing monsters and LP are protected by Waboku this turn.</span>" : ""}${player === 0 && relicNegated() ? " <span>Relic bonuses and penalties are negated.</span>" : ""}</p>`,
      );
    });
  return rows.join("");
}

// One portrait per opponent; a stored replay of that duel (the newest 100 are kept) makes it playable.
const replayKey = (started, character, loop, duel) =>
  [started, character, loop, duel].join(":");
// The replay buttons under a run in the history: one per recorded duel.
function runReplayStrip(run) {
  if (run.mode === "tag" || !run.timeline?.length) return "";
  return `<div class="run-replays" data-run-started="${esc(run.started_at)}" data-run-character="${run.character}">${run.timeline
    .map((x) => {
      const opponent = content.characters[x.opponent];
      return `<button class="run-replay ${x.won ? "won" : "lost"}" data-do="watch-replay" data-key="${esc(replayKey(run.started_at, run.character, x.loop, x.duel))}" disabled aria-label="${esc(opponent?.name || "Opponent")}, duel ${x.duel}: no replay"><img loading="lazy" src="assets/${esc(opponent?.sprite)}" alt=""><span>${x.loop > 1 ? "L" + x.loop + " · " : ""}${x.duel}</span></button>`;
    })
    .join(
      "",
    )}<small class="run-replay-note">Replays of your last 100 duels can be watched. Older ones are deleted automatically.</small></div>`;
}
// Marks which duels of the shown runs have a stored replay (reads the replay index).
async function markRunReplays() {
  let rows;
  try {
    rows = await runReplayIndex();
  } catch {
    return;
  }
  const keys = new Map(
    rows.map((x) => [
      replayKey(x.meta.started_at, x.meta.character, x.meta.loop, x.meta.duel),
      x.id,
    ]),
  );
  for (const b of document.querySelectorAll(".run-replay[data-key]")) {
    const id = keys.get(b.dataset.key);
    if (!id) continue;
    b.disabled = false;
    b.dataset.replay = id;
    b.classList.add("available");
    b.setAttribute(
      "aria-label",
      b.getAttribute("aria-label").replace(": no replay", ": watch replay"),
    );
  }
}
// Every duelist a replay can name: the roster and Watch CPU duel's extra opponents.
const replayDuelists = () => ({
  ...content.characters,
  ...content.cpuWatchOpponents,
});
// Collection > Replays: every duel kept on this device, newest first (replay-list.js).
async function renderReplays() {
  const rows = await replayRows().catch(() => []);
  if (screen !== "collection" || collectionKind !== "replays") return;
  const tiles = replayTiles(rows, {
    characters: replayDuelists(),
    esc,
    language: document.documentElement.lang,
  });
  shell(
    "Collection",
    `${collectionNavigation("replays")}<div class="replay-tools"><p class="muted">The last 100 duels on this device.</p>${btn("Open a replay file", "open-replay-file")}</div><div class="scroll">${
      tiles
        ? `<div class="replay-grid">${tiles}</div>`
        : '<div class="panel"><h2>No replays yet</h2><p>Your next duels are saved here.</p></div>'
    }</div>`,
  );
}
// Exports a kept duel as a file to send to someone.
async function shareReplay(id) {
  try {
    const row = (await replayRows()).find((x) => x.id === id),
      record = row && (await loadReplay(id));
    if (!record) throw Error("This replay is no longer available.");
    const characters = replayDuelists(),
      teams = replayTeams(row.meta),
      names = teams?.map((side) =>
        side.map((who) => characters[who]?.name || "Unknown").join(" and "),
      );
    const bytes = await packReplayFile(record, {
        teams,
        characters,
        modded: row.modded,
      }),
      done = await shareReplayFile(bytes, replayFileName(names, row.at));
    if (done) toast(done);
  } catch (error) {
    toast(error.message);
  }
}
// Asks for a replay file someone sent and plays it. It is not added to the kept duels.
function pickReplayFile() {
  const input = document.createElement("input");
  // No accept list: phones grey out files whose type they do not know.
  input.type = "file";
  input.hidden = true;
  document.body.append(input);
  input.addEventListener("cancel", () => input.remove());
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.remove();
    if (!file) return;
    try {
      const { record, teams } = await readReplayFile(file, replayDuelists());
      if (record.modded)
        toast(
          "This replay was made with mods. Without them it may stop early.",
        );
      playReplay(record, teams, { opened: true });
    } catch (error) {
      toast(error.message);
    }
  });
  input.click();
}
// Loads a stored replay and plays it in the replay viewer.
async function watchReplay(id) {
  const record = await loadReplay(id).catch(() => null),
    row = record && (await replayRows()).find((x) => x.id === id);
  if (!row) {
    toast("This replay is no longer available.");
    return;
  }
  playReplay(record, replayTeams(row.meta), { meta: row.meta });
}
// Stands in for a duelist a replay does not name (an older Tag or Draft duel, or a character from a mod).
const UNKNOWN_DUELIST = -1;
// Plays a duel's record. teams: replay-files.js replayTeams. meta: the run it is from, for a duel of this device.
// opened: it came from a file, so it cannot be flagged as this player's own duel.
function playReplay(record, teams, { meta = null, opened = false } = {}) {
  const characters = replayDuelists(),
    known = (id) => (characters[id] ? id : UNKNOWN_DUELIST),
    sides = record.start?.[10] ? 2 : 1, // duelists per side: engine.start's Tag teams
    seats = [0, 1].map((side) =>
      Array.from({ length: sides }, (_, seat) => known(teams?.[side]?.[seat])),
    ),
    returnTo = collectionKind === "replays" ? "replays" : "history";
  characters[UNKNOWN_DUELIST] = {
    ...content.characters[0],
    name: "Unknown duelist",
    sprite: "time-wizard.png",
  };
  // prepare: an older replay of this run's own duel takes the run's randomized cards (flag 10b84ca9, Dec 13).
  screen = "cpu";
  clearTimeout(aiTimer);
  track("duel");
  cpuViewer = new ReplayViewer({
    root: app,
    content: { ...content, characters },
    inspect,
    dialog,
    presenter: watchPresenter,
    record,
    characters: seats.map((side) => side[0]),
    teams: seats,
    prepare:
      state.run &&
      meta?.started_at === state.run.started_at &&
      meta.character === state.run.character
        ? prepareEngine
        : null,
    onFlag: opened
      ? null
      : (duel, context) => openBehaviourReport(captureBehaviour(duel, context)),
    onExit: async () => {
      cpuViewer = null;
      replayRandom = null; // Dec 23b
      collectionKind = returnTo;
      go("collection");
    },
  });
  replayRandom = cpuViewer; // Dec 23b: its randomized cards win over the run's while it is watched
}
// Run progress (run-progress.js) on the opponent and shop screens between duels.
function mountRunStrip() {
  mountRunProgress(
    app.querySelector(".page"),
    state.run,
    { content, dialog },
    { shop: screen === "shop" },
  );
}
// The "Run timeline" strip: one entry per duel with opponent, result and turns.
function runTimelineMarkup(run) {
  return `<section class="run-timeline"><h3>Run timeline</h3>${(run.timeline || []).map((x) => `<span class="${x.won ? "won" : "lost"}">${x.loop > 1 ? "Loop " + x.loop + " · " : ""}Duel ${x.duel}: ${esc(content.characters[x.opponent]?.name)} — ${x.won ? "Win" : "Loss"} · ${x.lp_after_healing.toLocaleString()} LP</span>`).join("") || "<p>Detailed timeline is available for duels played after this update.</p>"}</section>`;
}

installShopGestures(document, {
  tap: (index) => {
    if (tagUI)
      return tagUI
        .action("select", { dataset: { index } })
        .catch((e) => toast(e.message));
    if (screen === "shop")
      return action("select-purchase", { dataset: { index } });
  },

  hold: (index) => {
    if (tagUI)
      return tagUI
        .action("item", { dataset: { index } })
        .catch((e) => toast(e.message));
    if (screen === "shop") return action("item-info", { dataset: { index } });
  },
});

// Run History > Records (user, 2026-11-11, after a player asked how long a duelist took him): for each duelist with a
// recorded run, the highest level cleared and the runs and wins on this device, then wins/runs at each level played.
let historyView = "runs";
// Per-duelist win records grouped by character, for the history's records view.
function characterRecordsMarkup(rows) {
  const byCharacter = new Map();
  for (const row of rows) {
    const duelist = content.characters[row.character];
    if (!duelist) continue;
    const record = byCharacter.get(row.character) || {
      id: row.character,
      name: duelist.name,
      sprite: duelist.sprite,
      runs: 0,
      wins: 0,
      levels: new Map(),
    };
    record.runs++;
    const won = row.result === "complete";
    if (won) record.wins++;
    const level = row.easy ? -2 : row.challenge_level || 0,
      tally = record.levels.get(level) || [0, 0];
    tally[1]++;
    if (won) tally[0]++;
    record.levels.set(level, tally);
    byCharacter.set(row.character, record);
  }
  // Highest challenge level cleared with a duelist (-1 none, at most 6).
  const cleared = (id) =>
    Math.min(6, Number(state.profile.character_levels?.[id] ?? -1));
  const list = [...byCharacter.values()].sort(
    (a, b) =>
      cleared(b.id) - cleared(a.id) ||
      b.wins - a.wins ||
      b.runs - a.runs ||
      a.name.localeCompare(b.name),
  );
  if (!list.length) return "";
  return `<table class="character-records"><thead><tr><th scope="col">Duelist</th><th scope="col">Highest level cleared</th><th scope="col">Runs</th><th scope="col">Wins</th><th scope="col">Win rate</th></tr></thead><tbody>${list
    .map(
      (e) =>
        `<tr><th scope="row"><img loading="lazy" decoding="async" src="assets/${e.sprite}" alt=""><span><b>${esc(e.name)}</b><small>${[
          ...e.levels,
        ]
          .sort((a, b) => a[0] - b[0])
          .map(
            ([level, [wins, total]]) =>
              `<i><span>${level === -2 ? "Easy" : "Level " + level}</span> ${wins}/${total}</i>`,
          )
          .join(
            "",
          )}</small></span></th><td>${cleared(e.id) >= 0 ? `Level ${cleared(e.id)}` : "—"}</td><td>${e.runs}</td><td>${e.wins}</td><td>${Math.round((100 * e.wins) / e.runs)}%</td></tr>`,
    )
    .join("")}</tbody></table>`;
}
const runHistoryRows = () => state.history || state.profile.run_history || [];
// What Details opens under a run: its replays, the optional champion and the timeline.
const runDetailsMarkup = (row) =>
  runReplayStrip(row) +
  (row.encore_won ? "<p>Optional champion defeated.</p>" : "") +
  runTimelineMarkup(row);
// Draws the run history (Collection tab) with its runs and records views.
function renderRunHistory() {
  const rows = runHistoryRows();
  shell(
    "Collection",
    `${collectionNavigation("history")}<div class="history-views">${[
      ["runs", "Runs"],
      ["records", "Records"],
    ]
      .map(([kind, label]) =>
        btn(
          label,
          "history-view",
          `data-view="${kind}" aria-pressed="${historyView === kind}"`,
          historyView === kind ? "primary" : "",
        ),
      )
      .join("")}</div><div class="scroll run-history">${
      (historyView === "records"
        ? characterRecordsMarkup(rows)
        : rows
            .map((row, index) => runRowMarkup(row, index, content))
            .join("")) ||
      '<div class="panel"><h2>No recorded runs yet</h2><p>Completed and lost runs will appear here. Older runs that were already deleted cannot be reconstructed.</p></div>'
    }</div>`,
  );
}

// Card Picker filters (50K survey, Dec 10): same search window, applied to the picker's list.
document.addEventListener("click", (e) => {
  const x = e.target.closest('[data-effect-search-clear="card-pick"]');
  if (x) {
    clearSearch("card-pick");
    refreshCardPick();
    return;
  }
  const b = e.target.closest('[data-effect-search="card-pick"]');
  if (b)
    openSearch(
      "card-pick",
      content.cards.filter((c) => !isRandomId(c.id)),
      refreshCardPick,
    );
});
// Clear (x) button of an effect search box.
document.addEventListener("click", (e) => {
  const x = e.target.closest("[data-effect-search-clear]");
  if (x && ["draft", "collection"].includes(x.dataset.effectSearchClear)) {
    clearSearch(x.dataset.effectSearchClear);
    if (x.dataset.effectSearchClear === "draft") resetDraftFilters();
    screen === "draft" ? renderDraft() : renderCollection();
    return;
  }
  const b = e.target.closest("[data-effect-search]");
  if (!b || !["draft", "collection"].includes(b.dataset.effectSearch)) return;
  openSearch(
    b.dataset.effectSearch,
    b.dataset.effectSearch === "draft"
      ? state.run.pool.map(card)
      : content.cards,
    () => {
      screen === "draft" ? renderDraft() : renderCollection();
    },
  );
});

let pendingDesktopProfile = null;

// Windows app: file chooser for importing desktop progress (Settings importer).
document.addEventListener("change", async (e) => {
  if (e.target.id !== "desktop-profile-file") return;

  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;

  try {
    if (file.size > 8000000)
      throw Error("Choose a profile file smaller than 8 MB.");

    pendingDesktopProfile = await file.text();

    dialog(
      "Import desktop progress?",
      `<p>Merge unlocks, achievement progress and run history from ${esc(file.name)}? Existing progress is kept; repeated imports do not add duplicate totals or history.</p><p>Your active runs, decks and settings will stay unchanged.</p>${btn("Merge progress", "import-profile-confirm")}${btn("Cancel", "close")}`,
    );
  } catch (error) {
    pendingDesktopProfile = null;
    toast(error.message);
  }
});

// cursed_artifacts classifies entries already present in artifacts; it is not a second inventory.
// "x2" badge when the run owns several copies of a relic.

function relicCountBadge(id) {
  const count = (state.run?.artifacts || []).filter((x) => x === id).length;
  return count > 1
    ? `<span class="relic-count" aria-label="${count} copies">×${count}</span>`
    : "";
}

// The distinct relic ids the run owns that the game knows.
function ownedRelics() {
  return [...new Set(state.run?.artifacts || [])].filter(
    (id) => content.artifacts[id] && content.artifactInfo[id],
  );
}

// Badges for counters on a card (turn counter, Spell Counters ...) on the duel board.
function cardCountersMarkup(entry) {
  const turns = Number.isFinite(entry.turnCount)
    ? `<span class="card-counter turn-counter" data-counter-kind="turn" data-count="${entry.turnCount}" title="${entry.turnCount} turns elapsed" aria-label="${entry.turnCount} turns elapsed">◷ ${entry.turnCount}</span>`
    : "";

  const raw = entry.counters || [],
    entries = Array.isArray(raw)
      ? raw
      : Object.entries(raw).map(([type, count]) => ({
          type: Number(type),
          count,
        }));

  const spell = entries.reduce(
    (sum, x) =>
      sum +
      ((x.type ?? x.counter_type ?? x[0]) === 1
        ? Number(x.count ?? x.counter_count ?? x[1] ?? 0)
        : 0),
    0,
  );

  // flag Dec 1 (a0d7af0fd6): every other counter kind (Balloon Lizard's, A-Counters, Wedge Counters...) showed nothing.
  const other = entries.reduce(
    (sum, x) =>
      sum +
      ((x.type ?? x.counter_type ?? x[0]) !== 1
        ? Number(x.count ?? x.counter_count ?? x[1] ?? 0)
        : 0),
    0,
  );

  return (
    turns +
    (spell
      ? `<span class="card-counter spell-counter" data-counter-kind="spell" data-count="${spell}" title="${spell} Spell Counters" aria-label="${spell} Spell Counters">✦ ${spell}</span>`
      : "") +
    (other
      ? `<span class="card-counter other-counter" data-counter-kind="other" data-count="${other}" title="${other} Counters" aria-label="${other} Counters">● ${other}</span>`
      : "")
  );
}

document.addEventListener("shop-ultra", () => {
  if (state?.settings.sound) {
    packSound("rare-shimmer");
  }
});

startStats(
  () =>
    !cpuViewer &&
    !duelBets &&
    !lesson &&
    !sandbox &&
    ![
      "loading",
      "title",
      "settings",
      "cosmetics",
      "collection",
      "achievements",
      "tutorial",
      "gallery",
    ].includes(screen),
);
// Run card "Run time" counts active playtime (Discord 2026-12-08, thewildlink; run-playtime.js): the solo run being played.
startRunPlaytime(() =>
  !cpuViewer &&
  !duelBets &&
  !lesson &&
  !sandbox &&
  !tagUI &&
  state?.run &&
  !["complete", "gameover"].includes(state.run.stage) &&
  ![
    "loading",
    "title",
    "settings",
    "cosmetics",
    "collection",
    "achievements",
    "tutorial",
    "gallery",
    "characters",
    "ending",
    "stats",
    "tag",
  ].includes(screen)
    ? runPlayId(state.run)
    : null,
);

// "Since <date>" line of a statistics panel.
const statsSince = (date) =>
  date ? `<p>Since ${esc(new Date(date).toLocaleDateString())}</p>` : "";

// Character Stats: every player's finished runs, one row per character, wins / losses per challenge level.
// Pressing a character opens its record against each CPU, by tier (user, 2026-11-24).
let characterStatsCpu = null;
// Layout F (user, 2026-11-25), like CPU Stats: every duelist's finished solo runs in a sortable, searchable list beside
// the picked one's win rate by Challenge Level and toughest CPUs. "All CPU records" opens renderCharacterCpu. Narrow
// screens show one at a time (Back returns to the list).
let characterStatsPick = null,
  characterListSort = "played";
const CHARACTER_LIST_SORTS = [
    ["played", "Most played"],
    ["best", "Best win rate"],
    ["worst", "Lowest win rate"],
    ["name", "A–Z"],
  ],
  CHARACTER_LEVELS = [-1, 0, 1, 2, 3, 4, 5, 6];
// Coloured by the player's run win rate: red low, green high (most duelists win 10-30% of runs).
const charRateColor = (rate) =>
  `hsl(${Math.round(120 * Math.min(1, rate / 0.35))},62%,52%)`;
// Best/Lowest put duelists with under 10 runs last.
function sortCharacterList(rows) {
  // Under 10 runs is too few for a fair rate.
  const few = (row) => row.n < 10,
    list = [...rows];
  if (characterListSort === "name")
    return list.sort((a, b) => a.name.localeCompare(b.name));
  if (characterListSort === "best" || characterListSort === "worst") {
    const dir = characterListSort === "best" ? -1 : 1;
    return list.sort(
      (a, b) => few(a) - few(b) || dir * (a.rate - b.rate) || b.n - a.n,
    );
  }
  return list.sort((a, b) => b.n - a.n || b.w - a.w);
}
let characterStatsRows = [];
// Statistics screen: every player's finished runs, a row per duelist (wins/losses per challenge level).
async function renderCharacterStats() {
  if (
    Number.isInteger(characterStatsCpu) &&
    content.characters[characterStatsCpu]
  )
    return renderCharacterCpu(characterStatsCpu);
  characterStatsCpu = null;
  shell(
    "Stats",
    `${statsNavigation("characters")}<div class="scroll character-stats cpu-stats" id="character-stats-panel"><p>Loading worldwide results…</p></div>`,
  );
  const panel = document.querySelector("#character-stats-panel");
  try {
    const stats = await fetchStats();
    if (!panel.isConnected) return;
    const results = stats.results || {},
      count = (i, level, result) =>
        Number(results[`${i}:${level}:${result}`]) || 0;
    characterStatsRows = (content.playable || [])
      .filter((i) => content.characters[i])
      .map((i) => {
        const levels = CHARACTER_LEVELS.map((level) => ({
            l: level,
            w: count(i, level, "w"),
            x: count(i, level, "l"),
          })),
          wins = levels.reduce((total, entry) => total + entry.w, 0),
          x = levels.reduce((total, entry) => total + entry.x, 0);
        return {
          id: i,
          name: content.characters[i].name,
          sprite: content.characters[i].sprite,
          levels,
          w: wins,
          x,
          n: wins + x,
          rate: wins + x ? wins / (wins + x) : 0,
        };
      })
      .filter((row) => row.n > 0);
    if (!characterStatsRows.length) {
      panel.innerHTML = `${statsSince(stats.resultsSince)}<p>No matching characters.</p>`;
      return;
    }
    const rows = sortCharacterList(characterStatsRows),
      open =
        rows.find((row) => row.id === characterStatsPick)?.id ??
        (cpuWide() ? rows[0].id : null);
    // A duelist's button in the list.
    const item = (row) =>
      `<button type="button" class="cpu-item${row.id === open ? " on" : ""}" data-do="character-stats-pick" data-duelist="${row.id}" data-name="${esc(row.name)}" aria-pressed="${row.id === open}"><img loading="lazy" decoding="async" src="assets/${esc(row.sprite)}" alt=""><b>${esc(row.name)}</b><small>${`{0} runs`.replace("{0}", row.n.toLocaleString())}</small><span class="cpu-pill" style="color:${charRateColor(row.rate)}" title="${esc(winLossText(row.w, row.x))}">${Math.round(100 * row.rate)}%</span></button>`;
    panel.innerHTML = `${statsSince(stats.resultsSince)}<div class="cpu-split character-split${open !== null ? " cpu-open" : ""}"><section class="cpu-list"><div class="cpu-list-tools">${statsSearch("characters", "Search characters")}<div class="cpu-sorts" role="group">${CHARACTER_LIST_SORTS.map(([kind, label]) => btn(label, "character-stats-sort", `data-sort="${kind}" aria-pressed="${kind === characterListSort}"`, kind === characterListSort ? "primary" : "")).join("")}</div></div><div class="cpu-items">${rows.map(item).join("")}</div><p class="stats-no-match" hidden>No matching characters.</p></section><section class="cpu-detail" id="character-detail" aria-live="polite"></section></div>`;
    const search = panel.querySelector(".stats-search"),
      view = (statsView.characters ||= { q: "" }),
      fold = (x) =>
        String(x || "")
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .toLowerCase();
    // Hides duelists whose name (accents folded) does not contain the search.
    const filter = () => {
      const query = fold(view.q).trim();
      let shown = 0;
      for (const el of panel.querySelectorAll(".cpu-item")) {
        el.hidden = !!query && !fold(el.dataset.name).includes(query);
        shown += !el.hidden;
      }
      panel.querySelector(".stats-no-match").hidden = !!shown || !query;
    };
    search.addEventListener("input", () => {
      view.q = search.value;
      filter();
    });
    filter();
    if (open !== null) renderCharacterDetail(open);
  } catch (error) {
    const reason = await explainOnlineError(error);
    if (panel.isConnected)
      panel.innerHTML = `<p>${esc(reason)}</p>${btn("Retry", "character-stats-retry")}`;
  }
}
// Selects one duelist in the split statistics view and loads its detail.
function openCharacterStats(id) {
  const split = document.querySelector(".character-split");
  if (!split) return renderCharacterStats();
  for (const el of split.querySelectorAll(".cpu-item")) {
    const active = Number(el.dataset.duelist) === id;
    el.classList.toggle("on", active);
    el.setAttribute("aria-pressed", String(active));
  }
  split.classList.add("cpu-open");
  if (!cpuWide())
    document.querySelector("#character-stats-panel")?.scrollTo(0, 0);
  renderCharacterDetail(id);
}
// The level chart comes from the numbers already loaded; the toughest CPUs (5 with the highest CPU win rate, from 15
// duels; 5 if none has 15) are the character's CPU records, one cached request shared with "All CPU records".
function renderCharacterDetail(id) {
  const target = document.querySelector("#character-detail"),
    row = characterStatsRows.find((x) => x.id === id),
    duelist = content.characters[id];
  if (!target || !row || !duelist) return;
  target.dataset.duelist = id;
  const top = Math.max(
    0.05,
    ...row.levels.map((entry) =>
      entry.w + entry.x ? entry.w / (entry.w + entry.x) : 0,
    ),
  );
  // One level's bar: win rate, height scaled to the duelist's best level.
  const bar = (entry) => {
    const total = entry.w + entry.x,
      rate = total ? entry.w / total : 0;
    return `<div class="char-level"${total ? " " + winLossAttrs(entry.w, entry.x) : ""}><b>${total ? Math.round(100 * rate) + "%" : "–"}</b><i style="height:${total ? Math.max(3, (100 * rate) / top).toFixed(1) : 0}%;background:${charRateColor(rate)}"></i></div>`;
  };
  target.innerHTML = `${btn("Back", "character-stats-close", "", "cpu-back")}<div class="cpu-detail-body"><div class="cpu-hero"><div class="cpu-hero-pic"><img src="assets/${esc(duelist.sprite)}" alt=""></div><h2>${esc(duelist.name)}</h2><strong style="color:${charRateColor(row.rate)}" title="${esc(winLossText(row.w, row.x))}">${Math.round(100 * row.rate)}%</strong><small>Run win rate</small><div class="cpu-facts"><div><b>${row.n.toLocaleString()}</b><span>Runs</span></div><div><b>${row.w.toLocaleString()}</b><span>Won</span></div><div><b>${row.x.toLocaleString()}</b><span>Lost</span></div></div></div><div class="cpu-vs"><h3>By Challenge Level</h3><p class="char-level-note"><span>Win rate</span> · <span>Runs</span></p><div class="char-levels">${row.levels.map(bar).join("")}</div><div class="char-level-labels">${row.levels.map((entry) => `<span><span>${`Lvl {0}`.replace("{0}", entry.l)}</span><small title="${`{0} runs`.replace("{0}", (entry.w + entry.x).toLocaleString())}">${(entry.w + entry.x).toLocaleString(undefined, { notation: "compact", maximumFractionDigits: 1 })}</small></span>`).join("")}</div><h3>Toughest CPUs</h3><div id="character-tough"><p>Loading CPU results…</p></div><button type="button" class="char-all-cpu" data-do="character-stats-cpu" data-duelist="${id}">All CPU records</button></div></div>`;
  void renderCharacterTough(id);
}
// Fills the "toughest opponents" box of a duelist's statistics.
async function renderCharacterTough(id) {
  const target = document.querySelector("#character-tough");
  if (!target) return;
  try {
    const stats = await cachedCpuStats(null, id);
    if (
      !target.isConnected ||
      document.querySelector("#character-detail")?.dataset.duelist !==
        String(id)
    )
      return;
    const tally = new Map();
    for (const [tier, group] of Object.entries(stats.tiers || {}))
      for (const row of cpuRows(group, tier)) {
        const total = tally.get(row.id) || { ...row, w: 0, l: 0 };
        total.w += row.w;
        total.l += row.l;
        tally.set(row.id, total);
      }
    const all = [...tally.values()].map((total) => ({
        ...total,
        n: total.w + total.l,
        rate: total.l / (total.w + total.l),
      })),
      enough = all.filter((total) => total.n >= 15),
      list = (enough.length ? enough : all.filter((total) => total.n >= 5))
        .sort((a, b) => b.rate - a.rate || b.n - a.n)
        .slice(0, 5);
    if (!list.length) {
      target.innerHTML = "<p>No CPU duels for this duelist yet.</p>";
      return;
    }
    const most = Math.max(0.01, list[0].rate);
    target.innerHTML = list
      .map(
        (total) =>
          `<div class="cpu-vs-row" ${winLossAttrs(total.l, total.w, true)}><span class="cpu-vs-who"><img loading="lazy" decoding="async" src="assets/${esc(total.sprite)}" alt=""><span>${esc(total.name)}</span></span><span class="cpu-vs-track"><i style="width:${Math.max(2, (100 * total.rate) / most).toFixed(1)}%;background:${cpuRateColor(total.rate)}"></i></span><b>${Math.round(100 * total.rate)}%</b><small>${`{0} duels`.replace("{0}", total.n.toLocaleString())}</small></div>`,
      )
      .join("");
  } catch (error) {
    const reason = await explainOnlineError(error);
    if (target.isConnected) target.innerHTML = `<p>${esc(reason)}</p>`;
  }
}

// CPU Stats (user, 2026-11-24): every player's finished solo duels against each CPU, grouped by the tier of the deck
// it played; pressing an opponent shows its record against each player character. Counts arrive as the player's
// [wins, losses] (global-stats.js recordCpuResult) and are shown from the CPU's side. Read only when this tab is open,
// and kept for a minute so going back and forth costs no extra requests.
// One tab per tier (user, 2026-11-24: "otherwise it will be one massive list"); the chosen tab is shared by the overview
// and an opponent's page, so pressing a Tier 2 opponent opens its Tier 2 record.
let cpuStatsOpponent = null,
  cpuStatsTier = "1";
const cpuStatsCache = new Map();
// Tier tabs of the CPU statistics; groups are cpuGroups' [key, label, rows].
const cpuTierTabs = (groups, selected, action = "cpu-stats-tier") =>
  `<div class="device-record-tabs cpu-tier-tabs" role="tablist">${groups.map(([tierKey, label]) => btn(label, action, `data-tier="${tierKey}" role="tab" aria-selected="${tierKey === selected}"`, tierKey === selected ? "primary" : "")).join("")}</div>`;
// Fetches CPU statistics from the server, cached for 60 seconds per key (opponent, or a duelist as 'c<id>').
async function cachedCpuStats(opponent, character = null) {
  const key = character !== null ? "c" + character : (opponent ?? "all"),
    hit = cpuStatsCache.get(key);
  if (hit && Date.now() - hit.at < 60000) return hit.data;
  const data = await fetchCpuStats(opponent, character);
  cpuStatsCache.set(key, { at: Date.now(), data });
  return data;
}
// Display name of an opponent tier (tier 0 is the opening duel).
const cpuTierLabel = (tier) =>
  Number(tier) === 0 ? "Opening duel" : "Tier " + tier;
// Table of opponents with CPU/player win counts; list items are {id, name, sprite, w, l} from the player's side.
// `games` heads the column with the number played.
function cpuStatsTable(first, list, player = false, games = "Duels") {
  // list: [{id,name,sprite,w,l}] from the player's side. The CPU tab shows CPU wins (= player losses) first; a player
  // character's page (player=true) shows that duelist's own wins.
  const shade = (wins, total) =>
      `background:hsla(${Math.round((wins / total) * 120)},55%,42%,${(Math.min(1, total / 10) * 0.35 + 0.06).toFixed(2)})`,
    heads = player
      ? ["Wins", "Losses", "Win rate"]
      : ["CPU wins", "CPU losses", "CPU win rate"];
  return `<div class="character-stats-wrap"><table class="character-stats-table relic-stats-table cpu-stats-table"><thead><tr><th scope="col">${first}</th><th scope="col">${games}</th>${heads.map((heading) => `<th scope="col">${heading}</th>`).join("")}</tr></thead><tbody>${list
    .map((row) => {
      const total = row.w + row.l,
        wins = player ? row.w : row.l,
        rate = wins / total,
        name = esc(row.name),
        portrait = row.sprite
          ? `<img loading="lazy" decoding="async" src="assets/${esc(row.sprite)}" alt="">`
          : "";
      return `<tr data-name="${name}"><th scope="row">${row.open ? `<button type="button" class="relic-stats-name" data-do="cpu-stats-opponent" data-opponent="${row.id}">${portrait}${name}</button>` : `<span class="cpu-stats-name">${portrait}${name}</span>`}</th><td data-v="${total}" data-n="${total}">${total}</td><td class="cs-w" data-v="${wins}" data-n="${total}">${wins}</td><td class="cs-l" data-v="${total - wins}" data-n="${total}">${total - wins}</td><td class="cs-rate" data-v="${rate}" data-n="${total}" style="${shade(wins, total)}">${Math.round(100 * rate)}%</td></tr>`;
    })
    .join("")}</tbody></table></div>`;
}
// Tier groups for tabs: Opening duel, Tier 1-4, and Tier 4's Ultimate Collector decks apart.
function cpuGroups(tiers, open) {
  const groups = [];
  for (const tier of ["0", "1", "2", "3", "4"]) {
    const rows = cpuRows(tiers[tier], tier).map((row) => ({ ...row, open }));
    if (tier === "4") {
      const collectors = rows.filter(
        (row) => content.characters[row.id].ultimate_collector,
      );
      groups.push(
        ["4", "Tier 4", rows.filter((row) => !collectors.includes(row))],
        ["uc", "Ultimate Collectors", collectors],
      );
    } else groups.push([tier, cpuTierLabel(tier), rows]);
  }
  return groups.filter(([, , rows]) => rows.length);
}
// A duelist's record against each CPU opponent, grouped by tier.
async function renderCharacterCpu(character) {
  const duelist = content.characters[character];
  shell(
    "Stats",
    `${statsNavigation("characters")}<div class="scroll character-stats cpu-stats" id="character-cpu-panel"><p>Loading CPU results…</p></div>`,
  );
  const panel = document.querySelector("#character-cpu-panel"),
    head = `<div class="cpu-stats-head">${btn("Back", "character-stats-back")}<img src="assets/${esc(duelist.sprite)}" alt=""><h2>${esc(duelist.name)}</h2></div>`;
  try {
    const stats = await cachedCpuStats(null, character);
    if (!panel.isConnected) return;
    const shown = cpuGroups(stats.tiers || {}, false),
      pick =
        shown.find(([tierKey]) => tierKey === cpuStatsTier) ||
        shown.find(([tierKey]) => tierKey === "1") ||
        shown[0];
    if (pick) cpuStatsTier = pick[0];
    panel.innerHTML = `${head}${statsSince(stats.since)}${pick ? `${cpuTierTabs(shown, pick[0], "character-cpu-tier")}${statsSearch("character-cpu", "Search opponents")}<div class="stats-group">${cpuStatsTable("Opponent", pick[2], true)}</div><p class="stats-no-match" hidden>No matching opponents.</p>` : "<p>No CPU duels for this duelist yet.</p>"}`;
    if (pick) sortableStats(panel, "character-cpu");
  } catch (error) {
    const reason = await explainOnlineError(error);
    if (panel.isConnected)
      panel.innerHTML = `${head}<p>${esc(reason)}</p>${btn("Retry", "cpu-stats-retry")}`;
  }
}
// Each opponent only in the tiers this game can field it (content.json cpuTiers, user 2026-12-08): rows a client with
// another roster sent under the same numbers stay hidden. tier=null for rows of player characters.
const cpuTierSets = new Map(),
  cpuTierHas = (tier, id) => {
    const list = content.cpuTiers?.[tier];
    if (!list) return true;
    if (!cpuTierSets.has(tier)) cpuTierSets.set(tier, new Set(list));
    return cpuTierSets.get(tier).has(Number(id));
  };
// Turns a {id: [wins, losses]} map into rows, dropping empty ones and opponents outside the tier.
const cpuRows = (group, tier = null) =>
  Object.entries(group || {})
    .map(([id, [wins, losses]]) => ({
      id: Number(id),
      w: Number(wins) || 0,
      l: Number(losses) || 0,
    }))
    .filter(
      (row) =>
        row.w + row.l > 0 &&
        content.characters[row.id] &&
        (tier === null || cpuTierHas(tier, row.id)),
    )
    .map((row) => ({
      ...row,
      name: content.characters[row.id].name,
      sprite: content.characters[row.id].sprite,
    }))
    .sort((a, b) => b.w + b.l - (a.w + a.l) || b.l - a.l);
// Layout C (user, 2026-11-25): the tier's opponents in a sortable, searchable list beside the picked one's record
// against each duelist. Narrow screens show one at a time (Back returns to the list). Picking an opponent updates the
// detail in place, so the list keeps its scroll; each opponent's record is one cached request.
let cpuListSort = "played";
const CPU_LIST_SORTS = [
  ["played", "Most played"],
  ["tough", "Toughest"],
  ["easy", "Easiest"],
  ["name", "A–Z"],
];
// Coloured by the CPU's win rate: green is easy for players, red is tough (most CPUs sit under 30%).
const cpuRateColor = (rate) =>
  `hsl(${Math.round(120 * (1 - Math.min(1, rate * 2.2)))},62%,52%)`;
// True on wide screens (760 px and up), where the CPU statistics use a split view.
const cpuWide = () => matchMedia("(min-width: 760px)").matches;
// rows: player-side {w,l}; the CPU won l. Toughest/Easiest put opponents with under 10 duels last.
function sortCpuList(rows) {
  // n: duels; rate: the CPU's win rate (the player's losses); few: under 10 duels.
  const duels = (row) => row.w + row.l,
    rate = (row) => row.l / duels(row),
    few = (row) => duels(row) < 10,
    list = [...rows];
  if (cpuListSort === "name")
    return list.sort((a, b) => a.name.localeCompare(b.name));
  if (cpuListSort === "tough" || cpuListSort === "easy") {
    const dir = cpuListSort === "tough" ? -1 : 1;
    return list.sort(
      (a, b) =>
        few(a) - few(b) || dir * (rate(a) - rate(b)) || duels(b) - duels(a),
    );
  }
  return list.sort((a, b) => duels(b) - duels(a) || b.l - a.l);
}
// Coloured rate pill (colour from cpuRateColor).
const cpuPill = (rate, tip = "") =>
  `<span class="cpu-pill" style="color:${cpuRateColor(rate)}"${tip ? ` title="${esc(tip)}"` : ""}>${Math.round(100 * rate)}%</span>`;
// Statistics tab listing the CPU opponents with their win rates against players.
async function renderCpuStats() {
  shell(
    "Stats",
    `${statsNavigation("cpu")}<div class="scroll character-stats cpu-stats" id="cpu-stats-panel"><p>Loading CPU results…</p></div>`,
  );
  const panel = document.querySelector("#cpu-stats-panel");
  try {
    const stats = await cachedCpuStats(null);
    if (!panel.isConnected) return;
    // Tabs only for tiers with results; the chosen one falls back to Tier 1, then the first with results.
    const shown = cpuGroups(stats.tiers || {}, true),
      pick =
        shown.find(([tierKey]) => tierKey === cpuStatsTier) ||
        shown.find(([tierKey]) => tierKey === "1") ||
        shown[0];
    if (!pick) {
      panel.innerHTML = `${statsSince(stats.since)}<p>No CPU duels recorded yet.</p>`;
      return;
    }
    cpuStatsTier = pick[0];
    const rows = sortCpuList(pick[2]);
    // Wide screens open the top opponent; narrow ones only an opponent the player picked.
    const open =
      rows.find((row) => row.id === cpuStatsOpponent)?.id ??
      (cpuWide() ? rows[0].id : null);
    // An opponent's button in the list.
    const item = (row) =>
      `<button type="button" class="cpu-item${row.id === open ? " on" : ""}" data-do="cpu-stats-opponent" data-opponent="${row.id}" data-name="${esc(row.name)}" aria-pressed="${row.id === open}"><img loading="lazy" decoding="async" src="assets/${esc(row.sprite)}" alt=""><b>${esc(row.name)}</b><small>${`{0} duels`.replace("{0}", (row.w + row.l).toLocaleString())}</small>${cpuPill(row.l / (row.w + row.l), winLossText(row.l, row.w, true))}</button>`;
    panel.innerHTML = `${statsSince(stats.since)}${cpuTierTabs(shown, pick[0])}<div class="cpu-split${open !== null ? " cpu-open" : ""}"><section class="cpu-list"><div class="cpu-list-tools">${statsSearch("cpu", "Search opponents")}<div class="cpu-sorts" role="group">${CPU_LIST_SORTS.map(([tierKey, label]) => btn(label, "cpu-stats-sort", `data-sort="${tierKey}" aria-pressed="${tierKey === cpuListSort}"`, tierKey === cpuListSort ? "primary" : "")).join("")}</div></div><div class="cpu-items">${rows.map(item).join("")}</div><p class="stats-no-match" hidden>No matching opponents.</p></section><section class="cpu-detail" id="cpu-detail" aria-live="polite"></section></div>`;
    const search = panel.querySelector(".stats-search"),
      view = (statsView.cpu ||= { q: "" }),
      fold = (x) =>
        String(x || "")
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .toLowerCase();
    // Hides opponents whose name (accents folded) does not contain the search.
    const filter = () => {
      const query = fold(view.q).trim();
      let shown = 0;
      for (const el of panel.querySelectorAll(".cpu-item")) {
        el.hidden = !!query && !fold(el.dataset.name).includes(query);
        shown += !el.hidden;
      }
      panel.querySelector(".stats-no-match").hidden = !!shown || !query;
    };
    search.addEventListener("input", () => {
      view.q = search.value;
      filter();
    });
    filter();
    if (open !== null) void renderCpuDetail(open);
  } catch (error) {
    const reason = await explainOnlineError(error);
    if (panel.isConnected)
      panel.innerHTML = `<p>${esc(reason)}</p>${btn("Retry", "cpu-stats-retry")}`;
  }
}
// Mark the picked opponent and fill the detail beside the list (or in its place on a narrow screen).
function openCpuOpponent(id) {
  const split = document.querySelector(".cpu-split");
  if (!split) return renderCpuStats();
  for (const el of split.querySelectorAll(".cpu-item")) {
    const active = Number(el.dataset.opponent) === id;
    el.classList.toggle("on", active);
    el.setAttribute("aria-pressed", String(active));
  }
  split.classList.add("cpu-open");
  if (!cpuWide()) document.querySelector("#cpu-stats-panel")?.scrollTo(0, 0);
  void renderCpuDetail(id);
}
// Fills the detail panel of one CPU opponent (record per duelist).
async function renderCpuDetail(id) {
  const target = document.querySelector("#cpu-detail"),
    duelist = content.characters[id];
  if (!target || !duelist) return;
  target.dataset.opponent = id;
  const tier = cpuStatsTier === "uc" ? "4" : cpuStatsTier,
    label = cpuStatsTier === "uc" ? "Ultimate Collectors" : cpuTierLabel(tier),
    back = btn("Back", "cpu-stats-back", "", "cpu-back");
  target.innerHTML = `${back}<p>Loading CPU results…</p>`;
  try {
    const stats = await cachedCpuStats(id);
    if (!target.isConnected || target.dataset.opponent !== String(id)) return;
    const rows = cpuTierHas(tier, id) ? cpuRows((stats.tiers || {})[tier]) : [],
      wins = rows.reduce((sum, row) => sum + row.w, 0),
      losses = rows.reduce((sum, row) => sum + row.l, 0),
      total = wins + losses,
      top = Math.max(0.01, ...rows.map((row) => row.l / (row.w + row.l)));
    if (!total) {
      target.innerHTML = `${back}<p>No duels against this CPU yet.</p>`;
      return;
    }
    // One duelist's record against this CPU, the bar scaled to the CPU's best rate.
    const row = (row) => {
      const rate = row.l / (row.w + row.l);
      return `<div class="cpu-vs-row" data-name="${esc(row.name)}" ${winLossAttrs(row.l, row.w, true)}><span class="cpu-vs-who"><img loading="lazy" decoding="async" src="assets/${esc(row.sprite)}" alt=""><span>${esc(row.name)}</span></span><span class="cpu-vs-track"><i style="width:${Math.max(2, (100 * rate) / top).toFixed(1)}%;background:${cpuRateColor(rate)}"></i></span><b>${Math.round(100 * rate)}%</b><small>${`{0} duels`.replace("{0}", (row.w + row.l).toLocaleString())}</small></div>`;
    };
    target.innerHTML = `${back}<div class="cpu-detail-body"><div class="cpu-hero"><div class="cpu-hero-pic"><img src="assets/${esc(duelist.sprite)}" alt=""></div><h2>${esc(duelist.name)}</h2><strong style="color:${cpuRateColor(losses / total)}" title="${esc(winLossText(losses, wins, true))}">${Math.round((100 * losses) / total)}%</strong><small><span>CPU win rate</span> · <span>${label}</span></small><div class="cpu-facts"><div><b>${total.toLocaleString()}</b><span>Duels</span></div><div><b>${losses.toLocaleString()}</b><span>CPU wins</span></div><div><b>${wins.toLocaleString()}</b><span>CPU losses</span></div></div></div><div class="cpu-vs"><h3>Against each duelist</h3>${rows.map(row).join("")}</div></div>`;
  } catch (error) {
    const reason = await explainOnlineError(error);
    if (target.isConnected)
      target.innerHTML = `${back}<p>${esc(reason)}</p>${btn("Retry", "cpu-stats-retry")}`;
  }
}

// Worldwide totals tab, loaded from the statistics Worker.
async function renderGlobalStats() {
  shell(
    "Stats",
    `${statsNavigation("global")}<div class="scroll" id="global-stats-panel"><p>Loading worldwide totals…</p></div>`,
  );

  const panel = document.querySelector("#global-stats-panel");

  try {
    const stats = await fetchStats();
    if (!panel.isConnected) return;
    panel.innerHTML = `${statsSince(stats.since)}<div class="global-stats-grid">${[
      ["Total Players", stats.firstTimePlayers ?? stats.devices],
      ["Runs started", stats.runs],
      ["Duels started", stats.duels],
      ["Duels won", stats.wins],
      ["Duels lost", stats.losses],
      ["Active play hours", (stats.seconds / 3600).toFixed(1)],
    ]
      .map(
        ([label, value]) =>
          `<section class="panel" ${label === "Total Players" ? 'data-do="device-secret" role="button" tabindex="0" aria-label="Total Players"' : ""}><h2>${esc(Number(value).toLocaleString())}</h2><p>${label}</p></section>`,
      )
      .join("")}</div>${relicStatsMarkup(stats.results || {})}`;
    const relics = panel.querySelector(".relic-stats");
    if (relics) sortableStats(relics, "relics");
  } catch (error) {
    const reason = await explainOnlineError(error);
    if (panel.isConnected)
      panel.innerHTML = `<p>${esc(reason)}</p>${btn("Retry", "global-stats-retry")}`;
  }
}

// Draft tab: ranked play worldwide, and how often each duelist won a match (draft-stats.js).
async function renderDraftStats() {
  shell(
    "Stats",
    `${statsNavigation("draft")}<div class="scroll character-stats" id="draft-stats-panel"><p>Loading Draft results…</p></div>`,
  );
  const panel = document.querySelector("#draft-stats-panel");
  try {
    const stats = await fetchDraftStats();
    if (!panel.isConnected) return;
    const rows = cpuRows(draftResults(stats.characters)).sort(
      (a, b) => b.w - a.w || a.l - b.l,
    );
    panel.innerHTML = `${statsSince(stats.since)}<p>Full matches from Draft Duels Quick Match.</p>${draftTotalsMarkup(stats)}${
      rows.length
        ? `${statsSearch("draft", "Search duelists")}<div class="stats-group">${cpuStatsTable("Duelist", rows, true, "Matches")}</div><p class="stats-no-match" hidden>No matching duelists.</p>`
        : "<p>No Draft matches recorded yet.</p>"
    }`;
    if (rows.length) sortableStats(panel, "draft");
  } catch (error) {
    const reason = await explainOnlineError(error);
    if (panel.isConnected)
      panel.innerHTML = `<p>${esc(reason)}</p>${btn("Retry", "cpu-stats-retry")}`;
  }
}

// The Stats relic search matches effect text too (X0dia, Discord 2026-12-01), except for fused relics this profile has
// not found yet: those match their name only, so a search cannot hint at their effect.
const relicStatsSearch = (id) =>
  (content.fusedRelics || []).includes(id) &&
  !(state.profile?.fused_relics || []).includes(id)
    ? content.artifacts[id][0]
    : relicSearchText(id);
// Finished solo runs per relic held at the end, in a table each for normal, fused and shadow relics (relicResultGroups).
function relicStatsMarkup(results) {
  const groups = relicResultGroups(results, content);
  if (!Object.values(groups).some((rows) => rows.length)) return "";
  // One table, nothing when empty.
  const table = (title, list) =>
    list.length
      ? `<div class="stats-group"><h2>${title}</h2><div class="character-stats-wrap"><table class="character-stats-table relic-stats-table"><thead><tr><th scope="col">Relic</th><th scope="col">Runs</th><th scope="col">Won</th><th scope="col">Win rate</th></tr></thead><tbody>${list
          .map((row) => {
            const total = row.w + row.l,
              rate = row.w / total;
            return `<tr data-name="${esc(relicStatsSearch(row.id))}"><th scope="row"><button type="button" class="relic-stats-name" data-do="stats-relic" data-relic="${esc(row.id)}" aria-label="Inspect ${esc(content.artifacts[row.id][0])}"><img loading="lazy" decoding="async" src="${relicImage(content.artifactInfo[row.id]?.art)}" alt="">${esc(content.artifacts[row.id][0])}</button></th><td data-v="${total}" data-n="${row.w}">${total}</td><td data-v="${row.w}" data-n="${total}">${row.w}</td><td class="cs-rate" data-v="${rate}" data-n="${total}" style="background:hsla(${Math.round(rate * 120)},55%,42%,${(Math.min(1, total / 10) * 0.35 + 0.06).toFixed(2)})">${Math.round(100 * rate)}%</td></tr>`;
          })
          .join("")}</tbody></table></div></div>`
      : "";
  return `<section class="relic-stats"><p>Finished solo runs by the relics they ended with.</p>${statsSearch("relics", "Search relics")}${table(
    "Relics",
    groups.normal,
  )}${table("Fused relics", groups.fused)}${table("Shadow relics", groups.shadow)}<p class="stats-no-match" hidden>No matching relics.</p></section>`;
}

// Stats tables: tap a column heading to sort by it (again to reverse); the search box filters rows by name.
// Rows with no runs in the sorted column stay last; ties keep the most played order. The choice lasts until the game closes.
const statsView = {};
// Search box markup of a statistics table; `key` names which saved view it belongs to.
const statsSearch = (key, label) =>
  `<input type="search" class="stats-search" placeholder="${label}" aria-label="${label}" value="${esc(statsView[key]?.q || "")}" autocomplete="off" spellcheck="false">`;
// Makes the tables under root searchable and click-to-sort; the view (query, column, direction) is kept in statsView[key].
function sortableStats(root, key) {
  const view = (statsView[key] ||= { q: "", col: -1, dir: 1 }),
    tables = [...root.querySelectorAll("table")],
    fold = (text) =>
      String(text || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
  for (const table of tables) {
    [...table.tBodies[0].rows].forEach((row, i) => (row.dataset.i = i));
    [...table.tHead.rows[0].cells].forEach(
      (cell, i) =>
        (cell.innerHTML = `<button type="button" class="stats-sort" data-col="${i}">${cell.innerHTML}</button>`),
    );
  }
  // Orders each table by the chosen column: column 0 by name, others by data-v (no value last; ties by data-n, the most
  // played, then the original order); column -1 restores the original order.
  const sort = () => {
    for (const table of tables) {
      const body = table.tBodies[0],
        rows = [...body.rows],
        col = view.col,
        value = (row) => {
          const cell = row.cells[col];
          return cell?.dataset.v === undefined ? null : Number(cell.dataset.v);
        };
      if (col === 0)
        rows.sort(
          (a, b) =>
            view.dir *
            a.cells[0].textContent
              .trim()
              .localeCompare(b.cells[0].textContent.trim()),
        );
      else if (col > 0)
        rows.sort((a, b) => {
          const x = value(a),
            y = value(b);
          if (x === null || y === null)
            return (x === null) - (y === null) || a.dataset.i - b.dataset.i;
          return (
            view.dir * (x - y) ||
            Number(b.cells[col].dataset.n) - Number(a.cells[col].dataset.n) ||
            a.dataset.i - b.dataset.i
          );
        });
      else rows.sort((a, b) => a.dataset.i - b.dataset.i);
      body.append(...rows);
      [...table.tHead.rows[0].cells].forEach((cell, i) =>
        i === col
          ? cell.setAttribute(
              "aria-sort",
              view.dir > 0 ? "ascending" : "descending",
            )
          : cell.removeAttribute("aria-sort"),
      );
    }
  };
  // Hides rows that don't match the search, and tables with no row left.
  const filter = () => {
    const query = fold(view.q).trim();
    let shown = 0;
    for (const table of tables) {
      let visible = 0;
      for (const row of table.tBodies[0].rows) {
        row.hidden =
          !!query &&
          !fold(row.dataset.name + " " + row.cells[0].textContent).includes(
            query,
          );
        visible += !row.hidden;
      }
      shown += visible;
      (
        table.closest(".stats-group") || table.closest(".character-stats-wrap")
      ).hidden = !visible;
    }
    const none = root.querySelector(".stats-no-match");
    if (none) none.hidden = !!shown || !query;
  };
  root.addEventListener("click", (event) => {
    const b = event.target.closest(".stats-sort");
    if (!b || !root.contains(b)) return;
    const col = Number(b.dataset.col);
    view.dir = view.col === col ? -view.dir : col ? -1 : 1;
    view.col = col;
    sort();
  });
  root.querySelector(".stats-search")?.addEventListener("input", (event) => {
    view.q = event.target.value;
    filter();
  });
  if (view.col >= 0) sort();
  filter();
}

const coinMilestones = new WeakMap(),
  duelAnimations = new WeakMap(),
  coinProgress = new WeakMap();

const coinVoicePool = Array.from({ length: 3 }, () => new Audio());
let coinVoiceIndex = 0;

// Stops and releases the pooled coin-pickup sounds.
function stopCoinSounds() {
  for (const voice of coinVoicePool) {
    voice.pause();
    voice.removeAttribute("src");
    voice.load();
  }
}

let lastCoinSound = -1;

// Pickups that land during a finisher are 6 dB quieter, under its voice line.
function playCoinPickup(gain = 1) {
  const volume = (state.settings.sound || 0) / 100;
  if (!volume || document.hidden) return;

  const choices = [0, 1, 2].filter((i) => i !== lastCoinSound),
    pick = choices[Math.floor(Math.random() * choices.length)];
  lastCoinSound = pick;

  const sound = coinVoicePool[coinVoiceIndex++ % coinVoicePool.length];
  sound.pause();
  sound.src = assetURL(
    "sound/coin-pickup" + (pick ? "-" + (pick + 1) : "") + ".wav",
  );
  sound.load();
  balancedVolume(sound, volume, (juice.finisherPlaying() ? 0.38 : 0.75) * gain);
  sound.play().catch(() => {});
}

// Per-duel bookkeeping of running end-of-duel animations (pending promises, coin timing).
function duelAnimationState(owner) {
  let state = duelAnimations.get(owner);
  if (!state) {
    state = {
      pending: new Set(),
      nextCoinAt: 0,
      lane: 0,
      bossVictoryShown: false,
    };
    duelAnimations.set(owner, state);
  }
  return state;
}

// Registers an animation promise (capped at 12 s) so finishDuelAnimations() can wait for it.
function trackDuelAnimation(owner, promise) {
  const state = duelAnimationState(owner);
  promise = capWait(promise, 12000);
  state.pending.add(promise);
  promise.finally(() => state.pending.delete(promise));
  return promise;
}

const VICTORY_HOLD = 800;
// Time between two "+N coins" pop-ups of the duel (updateCoinMilestones).
const COIN_POPUP_GAP = 336;
// Waits for the duel's finishing animations before the victory banners and rewards appear.
async function finishDuelAnimations(owner) {
  // The PERFECT or overkill finisher has the screen to itself before the victory banners.
  // The longest finisher runs about 2.7 s, so 4 s is plenty; the old 8 s cap made the end of a duel hang on WebViews that
  // never report the banner's animation as finished (Discord GH-500, 2026-11-28: 10-15 s before the shop).
  await capWait(juice.finisherDone(), 4000);
  const animations = duelAnimationState(owner);
  let banner;
  if (
    !animations.bossVictoryShown &&
    snapshot?.finished?.player === 0 &&
    !isCardWin(snapshot.finished) &&
    (state.run?.encore_active || isBossRound(state.run))
  ) {
    animations.bossVictoryShown = true;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const field = document.querySelector(".field-wrap");
      if (field) {
        const box = pageRect(field),
          flash = document.createElement("div");
        flash.setAttribute("aria-hidden", "true");
        Object.assign(flash.style, {
          position: "fixed",
          left: box.left + "px",
          top: box.top + "px",
          width: box.width + "px",
          height: box.height + "px",
          zIndex: 300,
          pointerEvents: "none",
          background:
            "radial-gradient(ellipse at center, #ffe28c88 0%, #ffd45b33 52%, transparent 78%)",
        });
        document.body.append(flash);
        const animation = flash.animate(
          [{ opacity: 0 }, { opacity: 0.9, offset: 0.35 }, { opacity: 0 }],
          { duration: 760, easing: "ease-out" },
        );
        await animationSettled(animation);
        flash.remove();
      }
    }
  }
  let shown = 0;
  // This runs after the last cues and again when the duel closes; the tutorial's banner plays once.
  if (
    (animations.pending.size || (lesson && !animations.lessonBanner)) &&
    snapshot?.finished?.player === 0 &&
    !isCardWin(snapshot.finished) &&
    !document.querySelector(".victory-settlement")
  ) {
    const field = document.querySelector(".field-wrap");

    if (field) {
      const box = pageRect(field);
      banner = document.createElement("div");
      banner.className = "victory-settlement";
      banner.setAttribute("role", "status");
      banner.innerHTML =
        '<div class="victory-rays"></div><div class="victory-title"><span>DUEL WON</span><strong>VICTORY</strong>' +
        (lesson || sandbox ? "" : "<small>Collecting battle rewards</small>") +
        "</div>";
      Object.assign(banner.style, {
        left: box.left + "px",
        top: box.top + "px",
        width: box.width + "px",
        height: box.height + "px",
      });
      document.body.append(banner);
      shown = performance.now();
      if (lesson) animations.lessonBanner = true;
    }
  }

  try {
    while (animations.pending.size) await Promise.all([...animations.pending]);
    if (banner) {
      const left = VICTORY_HOLD - (performance.now() - shown);
      if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
    }
  } finally {
    banner?.remove();
  }
}

// After a duel move: which coin bonuses this duel has earned so far (reward-progress, cached by its inputs); refreshes
// the Coin bonuses window and floats "+N coins" over the field for each new one. silent: only mark them seen (resume).
async function updateCoinMilestones(silent = false) {
  if (!engine || !snapshot || snapshot.tag?.pvp || !py || lesson || sandbox)
    return;

  const owner = engine,
    run = state.run,
    events = owner.tagFacade ? snapshot.tag.rewardEvents : owner.summary();
  if (!events) return;

  try {
    // A pure calculation: skip the Python round trip when none of its inputs changed since the last move.
    const request = {
      run: {
        lp: snapshot.lp[0],
        round: run.round,
        character: run.character,
        guaranteed: run.guaranteed,
        artifacts: run.artifacts,
        encore_active: run.encore_active,
      },
      events,
      victory: snapshot.finished?.player === 0,
    };
    const key = JSON.stringify(request),
      cached = coinProgress.get(owner),
      earned =
        cached?.key === key
          ? cached.earned
          : await command("reward-progress", request);
    coinProgress.set(owner, { key, earned });

    if (owner !== engine || screen !== "duel") return;

    refreshCoinBonuses(earned);

    const seen = coinMilestones.get(owner) || new Set();
    coinMilestones.set(owner, seen);
    const animation = duelAnimationState(owner);

    // The "+N coins" pop-ups during the duel follow Coin Reward Pop-ups and Coin & Shop Effects, like the payout window's
    // texts (juice.rewardText); turned off they still played (player report, 2026-11-24).
    const popups = effectOn("coins") && effectOn("coinText");
    for (const [label, coins] of Object.entries(earned)) {
      if (seen.has(label)) continue;
      seen.add(label);
      if (silent || !popups) continue;

      // A finisher's word lands first (juice.finisherSlamEndsAt): pop-ups due during its slam start right after it.
      const now = Date.now(),
        wait = Math.max(
          0,
          animation.nextCoinAt - now,
          juice.finisherSlamEndsAt() - now,
        ),
        lane = animation.lane++ % 3;
      animation.nextCoinAt = now + wait + COIN_POPUP_GAP;
      trackDuelAnimation(
        owner,
        new Promise((resolve) =>
          setTimeout(() => {
            if (engine !== owner || screen !== "duel") {
              resolve();
              return;
            }
            const field = document.querySelector(".field-wrap");
            if (!field) {
              resolve();
              return;
            }
            const box = pageRect(field),
              el = document.createElement("div");
            el.className = "float-coins";
            el.title = label;
            el.setAttribute("aria-label", label + ": +" + coins + " coins");
            el.innerHTML = `<b>+${coins}</b><img src="assets/ui/coins.png" alt="coins">`;
            Object.assign(el.style, {
              left: box.left + box.width * (0.38 + lane * 0.12) + "px",
              top: box.top + box.height * 0.76 + "px",
            });
            document.body.append(el);
            setTimeout(() => {
              el.remove();
              resolve();
            }, 2040);
            playCoinPickup();
          }, wait),
        ),
      );
    }
  } catch (error) {
    console.warn("Coin milestone preview unavailable", error.message);
  }
}

// Personal statistics on this device: runs, wins, play time and records.
function renderPersonalStats() {
  const profile = state.profile,
    rows = state.history || profile.run_history || [],
    won = rows.filter((row) => row.result === "complete").length,
    first = Math.min(
      ...rows.map((row) => row.started_at || row.finished_at || Infinity),
    );

  const metrics = [
    ["Active hours played", Math.round(personalPlaySeconds() / 360) / 10],
    [
      "Runs started",
      Math.max(profile.runs || 0, rows.length, profile.wins || 0),
    ],
    ["Runs won", profile.wins || 0],
    ["Duels won", profile.victories || 0],
    ["Recorded runs lost", rows.length - won],
    ["Characters unlocked", profile.unlocked?.length || 0],
    ["Most coins held", profile.max_gold || 0],
    ["Most relics held", profile.max_artifacts || 0],
    ["Singles bought", profile.singles_bought || 0],
    ["Starter decks bought", profile.decks_bought || 0],
  ];

  shell(
    "Stats",
    `${statsNavigation("personal")}<div class="scroll personal-stats">${statsSince(Number.isFinite(first) && first * 1000)}<div class="personal-stat-grid">${metrics.map(([name, count]) => `<article class="panel"><strong>${Number(count).toLocaleString()}</strong><span>${name}</span></article>`).join("")}</div><section class="device-records"><div class="device-record-tabs" role="tablist">${[
      ["collectors", "Fallen Ultimate Collectors"],
      ["opponents", "Opponents"],
      ["online", "Online"],
    ]
      .map(([kind, label]) =>
        btn(
          label,
          "device-stats-tab",
          `data-tab="${kind}" role="tab" aria-selected="${kind === deviceStatsTab}"`,
          kind === deviceStatsTab ? "primary" : "",
        ),
      )
      .join(
        "",
      )}</div>${deviceStatsTab === "online" ? `<section id="online-records">${onlineRecordMarkup(profile.online_record, esc)}</section>` : deviceStatsTab === "opponents" ? `<section id="opponent-records">${opponentRecordMarkup(rows)}</section>` : '<section id="defeated-collectors"><h2>Defeated Ultimate Collector duelists</h2><p>Loading records…</p></section>'}</section></div>`,
  );

  if (deviceStatsTab === "collectors") void loadDefeatedCollectors();
}

let deviceStatsTab = "collectors";
// Wins and losses per opponent from Run History timelines. Runs saved before timelines were recorded can't add to it.
function opponentRecords(rows) {
  const tally = new Map();
  for (const row of rows)
    for (const x of row.timeline || []) {
      const total = tally.get(x.opponent) || {
        opponent: x.opponent,
        w: 0,
        l: 0,
      };
      if (x.won) total.w++;
      else total.l++;
      tally.set(x.opponent, total);
    }
  return [...tally.values()].sort(
    (a, b) => b.w + b.l - (a.w + a.l) || b.w - a.w,
  );
}
// "Opponents faced" table from Run History (most played first).
function opponentRecordMarkup(rows) {
  const list = opponentRecords(rows);
  return `<h2>Opponents faced</h2><p>Every duel in Run History, most played first. Runs from before duel timelines were saved aren't counted.</p>${
    list.length
      ? `<div class="opponent-record-grid">${list
          .map((total) => {
            const duelist = content.characters[total.opponent];
            return `<article class="opponent-record"><img loading="lazy" decoding="async" src="assets/${esc(duelist?.sprite)}" alt=""><b>${esc(duelist?.name || "Unknown duelist")}</b><span><em class="cs-w">${total.w}</em> W · <em class="cs-l">${total.l}</em> L</span></article>`;
          })
          .join("")}</div>`
      : "<p>No recorded duels yet.</p>"
  }`;
}

let defeatedCollectors = [];

// Loads the Ultimate Collectors the player has beaten into the Collection list.
async function loadDefeatedCollectors() {
  const target = document.getElementById("defeated-collectors");
  if (!target) return;

  try {
    const data = await command("collector-list");
    if (!target.isConnected) return;
    defeatedCollectors = data.duelists
      .filter((duelist) => duelist.status === "eliminated")
      .sort((a, b) => (b.defeatedAt || 0) - (a.defeatedAt || 0));

    target.innerHTML =
      "<h2>Defeated Ultimate Collector duelists</h2><p>Memorial records only — these duelists cannot be played again.</p>" +
      (defeatedCollectors
        .map(
          (duelist, i) =>
            `<article class="collector-memorial"><img src="assets/${esc(content.characters[duelist.character]?.sprite)}" alt="${esc(content.characters[duelist.character]?.name)}"><div><h3>${esc(duelist.name)}</h3><p>${esc(content.characters[duelist.character]?.name)} · ${rankFor(duelist.wins)} · ${Number(duelist.wins || 0)} match wins</p>${duelist.defeatedAt ? `<p>${esc(new Date(duelist.defeatedAt).toLocaleDateString())} · ${esc(duelist.defeatReason || "Defeated")}</p>` : ""}${duelist.defeatedDeck ? btn("View decks at defeat", "defeated-collector-deck", `data-index="${i}"`) : "<p>No deck snapshot was saved for this older duelist.</p>"}</div></article>`,
        )
        .join("") ||
        "<p>No defeated Ultimate Collector duelists recorded.</p>");
  } catch (error) {
    if (target.isConnected)
      target.innerHTML =
        "<h2>Defeated Ultimate Collector duelists</h2><p>" +
        esc(error.message) +
        "</p>";
  }
}

// Opens the deck of a beaten Ultimate Collector.
function showDefeatedCollector(index) {
  const duelist = defeatedCollectors[index];
  if (!duelist?.defeatedDeck) return;
  dialog(
    duelist.name + " — decks at defeat",
    "<p>Read-only snapshot from this duelist’s final match.</p>" +
      [
        ["main", "Main Deck"],
        ["side", "Side Deck"],
        ["extra", "Extra Deck"],
      ]
        .map(([key, label]) => {
          const ids = duelist.defeatedDeck[key] || [];
          return `<h3>${label} · ${ids.length} cards</h3>${ids.length ? `<div class="cardgrid">${ids.map((id) => `<button class="cardbtn" data-inspect="${id}"><img loading="lazy" src="${image(id)}" alt="${esc(card(id)?.name)}"><span>${esc(card(id)?.name)}</span></button>`).join("")}</div>` : "<p>Empty</p>"}`;
        })
        .join(""),
  );
}

// Shadow Betting progress follows linked devices (user, 2026-11-30): idle-bets-link.js, loaded on linked devices only, after every
// unlock sync, every SB_CLOUD_EVERY_MINUTES in Shadow Betting (upload only), on leaving it and before opening it. This device's save is replaced
// only while Shadow Betting is closed, never during one of its Destiny Duels in the Free Duel screen.
let sbLink = null;
// True when no Shadow Betting screen or Destiny Duel is open (the link sync may then replace its save).
const sbClosed = () =>
  screen !== "duel-bets" && !duelBets && !sandbox?.setup?.destiny;
// Syncs Shadow Betting's save over the device link (idle-bets-link.js, imported only when needed); no-op in the standalone app or without a link.
async function sbLinkSync({ link = deviceSync.link, adopt = sbClosed } = {}) {
  if (SB_MODE || !link?.group) return null;
  try {
    sbLink ??= (
      await import("./src/idle-bets/idle-bets-link.js")
    ).createSbLink();
    const result = await sbLink.sync(link, { adopt });
    // A save on the link means a linked device has Shadow Betting, so this one gets it too (older Workers drop that unlock).
    if (
      result.hasSave &&
      state?.profile &&
      !state.profile.shadow_betting_unlocked
    )
      await command("device-sync-merge", {
        flags: ["shadow_betting_unlocked"],
      });
    return result;
  } catch (error) {
    console.warn("Shadow Betting link sync", error);
    return null;
  }
}
const deviceSync = new DeviceSync(command, {
  afterSync: (link) => sbLinkSync({ link }),
});

// Opens the Link Devices window with the link's status and last sync time.
async function showDeviceSync({ code, message } = {}) {
  const { linked, group, last } = await deviceSync.run("status");
  const when = last?.at
    ? new Date(last.at).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
  // Link ID: two devices showing different IDs are on different links (Sir Renity, 2026-11-26).
  const link = linked && {
    id: String(group).slice(0, 4).toUpperCase(),
    when,
    error: last?.error,
  };
  dialog(
    "Link devices",
    linkDevicesMarkup(
      {
        link,
        code,
        message,
        betting: !!state.profile?.shadow_betting_unlocked,
      },
      btn,
      esc,
    ),
  );
}

// Linked devices sync unlocks (2026-11-11, fewer Cloudflare requests): at start, the next time a menu is open after a
// duel or run ends or an unlock changes, after the app was hidden 10+ minutes, and otherwise every 15 minutes in menus.
// The 60 s tick below is local only; it sends nothing unless one of those is due.
let deviceSyncTimer,
  deviceSyncDue = true,
  deviceSyncAt = 0,
  deviceSyncHiddenAt = 0,
  deviceSyncUnlocks = null;
const DEVICE_SYNC_EVERY = 900000,
  DEVICE_SYNC_AFTER_HIDDEN = 600000;
// Fingerprint of the profile fields that device linking shares (unlocks, achievements, sleeves ...).
const syncedUnlocks = (profile) =>
  profile
    ? JSON.stringify([
        profile.unlocked,
        profile.character_levels,
        profile.gallery_unlocked,
        profile.relicless_unlocked,
        profile.cpu_viewer_unlocked,
        profile.shadow_betting_unlocked,
      ])
    : "";
// After a command that changes shared fields, schedules a device-link sync (reads do not).
function noteDeviceSyncChange(action) {
  if (action === "device-sync-read") return;
  const now = syncedUnlocks(state?.profile);
  if (
    action !== "device-sync-merge" &&
    (action === "finish" ||
      (deviceSyncUnlocks !== null && now !== deviceSyncUnlocks))
  )
    deviceSyncDue = true;
  deviceSyncUnlocks = now;
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    deviceSyncHiddenAt = Date.now();
    return;
  }
  if (
    deviceSyncHiddenAt &&
    Date.now() - deviceSyncHiddenAt >= DEVICE_SYNC_AFTER_HIDDEN
  )
    deviceSyncDue = true;
  deviceSyncHiddenAt = 0;
});

// Starts the periodic device-link sync timer.
function startDeviceSync() {
  clearInterval(deviceSyncTimer);

  // One sync with the linked devices, only on menu screens and online; when due, or every DEVICE_SYNC_EVERY.
  const sync = async () => {
    if (
      deviceSync.linked === false ||
      document.hidden ||
      navigator.onLine === false ||
      tagUI ||
      ![
        "title",
        "settings",
        "collection",
        "stats",
        "achievements",
        "characters",
      ].includes(screen) ||
      quotaPausedUntil("progress")
    )
      return;
    if (!deviceSyncDue && Date.now() - deviceSyncAt < DEVICE_SYNC_EVERY) return;
    deviceSyncDue = false;
    deviceSyncAt = Date.now();
    try {
      const before = JSON.stringify(state.profile),
        result = await deviceSync.run("sync");
      if (
        result.linked &&
        before !== JSON.stringify(state.profile) &&
        !modal.open &&
        !tagUI &&
        ["title", "collection", "stats", "achievements", "characters"].includes(
          screen,
        )
      )
        render();
    } catch {
      /* Retry on the next menu sync; offline play keeps working. */
    }
  };

  void sync();
  deviceSyncTimer = setInterval(sync, 60000);
}

// Recovery is explicit; normal background backups never replace local progress.
// Reads the raw save text: the Android app's store, else the localStorage save key (shadow-run-mobile) (the web build swaps this for IndexedDB).

const loadDeviceSave = async () =>
  window.ShadowNative
    ? await ShadowNative.load()
    : localStorage.getItem("shadow-run-mobile") || "{}";
// Writes the raw save text to the same place loadDeviceSave reads.
const storeDeviceSave = async (data) => {
  if (window.ShadowNative) {
    if (!(await ShadowNative.store(data)))
      throw Error("Could not save recovered progress.");
  } else localStorage.setItem("shadow-run-mobile", data);
};
// The save this play uses: a mod's own save while it is on (mod-loader.js modSave), else the device's save. Cloud restores
// and the "saves are different" check use it, so a modded cloud save never lands in the normal save (user, 2026-12-12).
const loadPlayedSave = async () =>
  modSave.active() ? await modSave.load() : await loadDeviceSave();
const storePlayedSave = async (data) => {
  if (modSave.active()) await modSave.store(data);
  else await storeDeviceSave(data);
};

// Cloud save (device-backup.js): the first-start question is asked once, and the code dialog is the one place
// that explains it. cloudRestore holds a found save until the player confirms.
const CLOUD_ASKED = "ygo-cloud-save-asked";
let cloudRestore = null;
// Shows the player's cloud save code window. options.fresh: the code is new, so Done waits until it is kept somewhere.
function showCloudCode(intro, options) {
  const code = deviceBackup.status().code;
  if (code)
    dialog("Cloud save code", cloudCodeMarkup(code, intro, btn, esc, options));
}
// Draws the box with the last backup again; view: how Back up now is getting on.
function drawCloudStatus(view) {
  const box = app.querySelector("[data-cloud-status]");
  if (box)
    box.outerHTML = cloudStatusMarkup(deviceBackup.status(), btn, esc, view);
}
// The found (or replaced) save in cloudRestore beside this device's, which a broken save here must not stop.
async function showFoundSave() {
  const device = await py
    .saves()
    .then((text) => deviceBackup.deviceSummary(text))
    .catch(() => null);
  dialog("Restore from code", cloudFoundMarkup(cloudRestore, device, btn, esc));
}
// Firefox notice (user, 2026-11-13): every time the game opens in Firefox, explain that Compatibility Mode is on there
// because effects flickered a lot otherwise, and suggest another browser. Shown after any startup dialog closes.
// Sound effects this device could not decode (boot step 6 goes on without them, 2026-11-24). Shown once per device and
// again only if it still happens after an update. The Linux app's WebKitGTK decodes audio through GStreamer: its
// "good" plugins play the WAV and MP3 effects, libav the music.
function soundNotice(check) {
  // The music is AAC (.m4a). The Linux app's GStreamer plays it only with libav, which Debian and Ubuntu leave out, so a
  // player had sound effects but no music and no hint why (2026-11-24). canPlayType asks the media engine itself.
  const linux = window.ShadowDesktop?.platform === "linux";
  let noMusic = false;
  if (linux)
    try {
      noMusic = !document
        .createElement("audio")
        .canPlayType('audio/mp4; codecs="mp4a.40.2"');
    } catch {}
  if (!check?.undecodable && !noMusic) return;
  const key = "ygo-sound-notice",
    seen = (() => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    })();
  if (seen === replayVersion) return;
  if (modal.open) {
    modal.addEventListener(
      "close",
      () => setTimeout(() => soundNotice(check), 300),
      { once: true },
    );
    return;
  }
  try {
    localStorage.setItem(key, replayVersion);
  } catch {}
  const effects = !!check?.undecodable;
  dialog(
    effects ? "Sound effects are off" : "Music is off",
    `<p>${esc(effects ? "This device could not play the game's sound effects, so the game runs without them." : "This device cannot play the game's music, so the game runs without it.")}</p>${
      linux
        ? `<p>${esc('The Linux app plays sound through GStreamer. Install its "good" plugins and libav with your package manager, then restart the game:')}</p><pre class="sound-help">Ubuntu, Debian, Mint: gstreamer1.0-plugins-good gstreamer1.0-libav\nFedora: gstreamer1-plugins-good gstreamer1-plugin-libav\nArch, Manjaro: gst-plugins-good gst-libav\nopenSUSE: gstreamer-plugins-good gstreamer-plugins-libav</pre>`
        : `<p>${esc("Updating your browser, or trying another one, usually fixes this.")}</p>`
    }`,
  );
}
// "Don't show this again" (cynoid, Discord Dec 11) hides it on this device: remembered in localStorage, best effort.
const FIREFOX_NOTICE_OFF = "ygo-firefox-notice-off";
document.addEventListener("change", (e) => {
  if (!e.target.matches("input[data-firefox-notice-off]")) return;
  try {
    if (e.target.checked) localStorage.setItem(FIREFOX_NOTICE_OFF, "1");
    else localStorage.removeItem(FIREFOX_NOTICE_OFF);
  } catch {}
});
// One-time notice that Firefox runs in compatibility mode (waits for an open window to close first).
function firefoxNotice() {
  if (window.ShadowNative || !compatibilityBrowser()) return;
  try {
    if (localStorage.getItem(FIREFOX_NOTICE_OFF)) return;
  } catch {}
  if (modal.open) {
    modal.addEventListener("close", () => setTimeout(firefoxNotice, 300), {
      once: true,
    });
    return;
  }
  const enabled = compatibilityEnabled();
  dialog(
    "Playing on Firefox",
    `<p>${esc(enabled ? "Many of the game's effects flicker a lot in Firefox, so Compatibility Mode is on: blur, glow, 3D card turns and animated backgrounds are replaced with simpler versions." : "Compatibility Mode is off, so many of the game's effects may flicker a lot in Firefox.")}</p><p>${esc("For the full look and smoother animations, play in Chrome, Edge, Opera or Safari, or install the Android app.")}</p>${enabled ? `<p class="muted">${esc("You can turn Compatibility Mode off in Settings › Display, but you may see flickering.")}</p>` : ""}<label class="notice-hide" style="display:flex;align-items:center;gap:8px;margin:12px 0 0;cursor:pointer"><input type="checkbox" data-firefox-notice-off><span>${esc("Don't show this again")}</span></label><div class="actions">${btn("OK", "close")}</div>`,
  );
}
// The save as it is on this device, offered to cloud save. Turning cloud save on (or starting with it on) used to upload
// nothing until the next duel ended, so typing your own code in Restore found no save (Knightbloo, Discord 2026-11-28).
// The upload is skipped when this exact save was already sent with this code (device-backup.js).
function queueCloudSave() {
  py.saves()
    .then((data) => {
      if (uploadAllowed("backup")) deviceBackup.queue(data);
    })
    .catch((error) => console.warn("Cloud save:", error?.message || error));
}
// Cloud save on two devices (NickDemon, Discord 2026-12-01: the older PC's save overwrote the other one's progress).
// device-backup.js compares the saves once per start and uploads nothing until this settles it. A difference found while
// the game loads is settled before the saves are read, so using the cloud save needs no reload: only the cloud changed,
// it is used silently; both changed, the player picks. Found later (slow or no network at the start), the player is
// always asked, since this session may already have changed the save; using the cloud save then reloads.
let cloudSyncEarly = true,
  cloudSyncFound = null;
deviceBackup.setSyncHandler((found) => {
  if (cloudSyncEarly) cloudSyncFound = found;
  else void cloudSyncLate(found);
});
// At startup, waits up to 2.5 s for the cloud check, then (before the save loads) applies or asks about a newer cloud save.
async function cloudSyncBeforeLoad(check) {
  if (check)
    await Promise.race([
      check,
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  cloudSyncEarly = false;
  const found = cloudSyncFound;
  cloudSyncFound = null;
  if (!found) return;
  const choice =
    found.action === "download" ? "cloud" : await cloudSyncAsk(found);
  try {
    if (choice) await deviceBackup.resolveSync(choice, cloudSyncReplace);
  } catch (error) {
    console.warn("Cloud save:", error.message);
  }
}
// "Use cloud save": this device's save is replaced as Restore from code does (device link kept).
const cloudSyncReplace = (found) =>
  restoreRecovery(found.recovery, {
    loadSave: loadPlayedSave,
    storeSave: storePlayedSave,
  });
// Resolves 'cloud', 'device', or null when the window closed without an answer (nothing uploads this session then).
function cloudSyncAsk(found) {
  return new Promise((resolve) => {
    dialog("Cloud save", cloudSyncMarkup(found, esc), false);
    for (const b of modal.querySelectorAll("[data-cloud-sync]"))
      b.addEventListener(
        "click",
        () => {
          resolve(b.dataset.cloudSync);
          modal.close();
        },
        { once: true },
      );
    modal.addEventListener("close", () => resolve(null), { once: true });
  });
}
// Handles a cloud save found after startup: waits for open windows to close, asks, then restores or keeps the device save.
async function cloudSyncLate(found) {
  while (modal.open)
    await new Promise((resolve) =>
      modal.addEventListener("close", resolve, { once: true }),
    );
  const choice = await cloudSyncAsk(found);
  if (!choice) return;
  if (choice === "device") {
    await deviceBackup.resolveSync("device");
    queueCloudSave();
    return;
  }
  deviceBackup.destroy();
  try {
    await deviceBackup.resolveSync("cloud", cloudSyncReplace);
    location.reload();
  } catch (error) {
    deviceBackup.resume();
    dialog("Cloud save", `<p>${esc(error.message)}</p>`);
  }
}
// Cloud-save startup steps: migrate old settings, queue an upload, show the notice for a new device.
function cloudStartup(newDevice) {
  deviceBackup.migrate();
  if (deviceBackup.isEnabled()) queueCloudSave();
  const notice = deviceBackup.notice();
  if (notice) {
    deviceBackup.clearNotice();
    showCloudCode(
      notice === "changed"
        ? "Your cloud save needed a new code. Your new code:"
        : "Cloud save is now encrypted with a code that only you have. Your code:",
    );
    return;
  }
  if (
    newDevice &&
    localStorage.getItem("ygo-cloud-saves-enabled") === null &&
    !localStorage.getItem(CLOUD_ASKED)
  ) {
    localStorage.setItem(CLOUD_ASKED, "true");
    dialog("Cloud save", cloudFirstBootMarkup(btn));
  }
}

// One importer for every "import a save file" button (survey, 2026-11-25: Settings › Devices & App failed while the web
// panel's Import save backup in About and Tutorial worked). The web panel (tools/pwa/pwa.js) calls it once the game runs
// and keeps its own copy only for a game that failed to start.
async function importSaveFile(file) {
  try {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024)
      throw Error("Recovery file is too large.");
    let recovery;
    try {
      recovery = recoveryFromFile(JSON.parse(await file.text()));
    } catch (error) {
      throw error instanceof SyntaxError
        ? Error("Choose a save file exported from the game.")
        : error;
    }
    validateRecovery(recovery);

    if (
      !confirm(
        "Import this save? This replaces current runs, progress and Ultimate Collectors.",
      )
    )
      return;

    deviceBackup.destroy();

    await restoreRecovery(recovery, {
      loadSave: loadDeviceSave,
      storeSave: storeDeviceSave,
    });

    location.reload();
  } catch (error) {
    deviceBackup.resume();
    dialog("Save recovery", `<p>${esc(error.message)}</p>`);
  }
}
window.ygoImportSaveFile = importSaveFile;

// Dec 23b (itch.io, xyncht, 2026-12-22): the way out of a save that stops the start (save-rescue.js). unreadable: the save
// text cannot be read; the block replaces the loading screen and the start waits until the player starts with a new save
// (resolves true when the damaged text was kept as a copy). Otherwise the block sits under the "Could not start" error
// (host). Restoring from a code or a file reloads the game, as in Settings.
async function saveRescue(stored, unreadable, host = null) {
  const text = typeof stored === "string" ? stored : String(stored ?? "");
  const kept = await keepDamagedCopy(text),
    native = !!window.ShadowNative,
    code = deviceBackup.status().code;
  const box = document.createElement(unreadable ? "section" : "div"),
    loading = unreadable ? app.querySelector(".loading") : null; // .loading sets display, so [hidden] would not hide it
  if (unreadable) {
    box.className = "loading";
    if (loading) loading.style.display = "none";
    app.append(box);
  } else if (host) host.append(box);
  else return kept;
  box.innerHTML = saveRescueMarkup(
    { unreadable, kept, native, imports: !modSave.active(), hasCode: !!code },
    esc,
  );
  const status = box.querySelector(".save-rescue-status");
  let taken = false;
  return new Promise((resolve) => {
    box.addEventListener("click", async (event) => {
      const which =
        event.target.closest("[data-save-rescue]")?.dataset.saveRescue;
      if (!which) return;
      if (which === "code" || which === "own-code") {
        await action("cloud-restore-open");
        const input = modal.querySelector("#cloud-restore-code");
        // Filled in for the player, so it starts as dots like every shown code (streamers, 2026-12-23).
        if (input && which === "own-code") {
          input.value = code;
          input.classList.add("secret-input");
          input.addEventListener(
            "input",
            () => input.classList.remove("secret-input"),
            { once: true },
          );
        }
        return;
      }
      if (which === "take") {
        if (native) {
          const ok = await copyText(text);
          status.textContent = ok ? "Copied" : "Copy failed";
          taken ||= ok;
        } else {
          downloadText(text, "YGO-Rogue-damaged-save.txt");
          taken = true;
        }
        return;
      }
      if (which !== "fresh") return;
      if (
        !kept &&
        !taken &&
        !confirm(
          "The damaged save could not be copied and will be replaced. Start with a new save anyway?",
        )
      )
        return;
      if (
        code &&
        deviceBackup.isEnabled() &&
        !confirm(
          "Cloud save is on. Once the new save makes progress, it replaces your cloud save. To keep your cloud progress, choose Restore my cloud save instead. Start with a new save?",
        )
      )
        return;
      box.remove();
      if (loading) loading.style.display = "";
      resolve(kept);
    });
  });
}
// Settings › Saved Data › Other recovery options: the newest damaged save kept by saveRescue.
document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-damaged-save]");
  if (!button) return;
  try {
    const [copy] = await damagedCopies();
    if (!copy) throw Error("No damaged save is kept on this device.");
    if (window.ShadowNative)
      button.textContent = (await copyText(copy.text))
        ? "Copied"
        : "Copy failed";
    else downloadText(copy.text, "YGO-Rogue-damaged-save.txt");
  } catch (error) {
    toast(error.message);
  }
});
document.addEventListener("change", async (event) => {
  if (event.target.id !== "device-recovery-file") return;
  try {
    await importSaveFile(event.target.files[0]);
  } finally {
    event.target.value = "";
  }
});

window.addEventListener("resize", () => tagUI?.drawTurnTimer?.());

// Hover previews share the same facts as Inspect, including per-copy stat changes.

installHandHover(app);
// Opens the card window for a card tile (controller X, the Inspect hotkey).
function inspectElement(el) {
  const id = Number(
    el.dataset.inspect ||
      el.dataset.preview ||
      el.dataset.code ||
      el.dataset.id,
  );
  if (!id || !card(id)) return false;
  if (screen === "duel") setPreview(id, el);
  noteCardNavSource(el);
  inspect(id);
  if (screen === "duel") addPileActions(el);
  return true;
}
// Controller buttons replay existing inputs; these hooks cover what has no pointer equivalent.
const padUsable = (el) => !!el && !el.disabled && el.checkVisibility();
// The coin toss, dice or wheel Start button while it waits (duel-presentation.js waitForTossStart).
const padTossStart = () =>
  screen === "duel" ? document.querySelector(".toss-start") : null;
// Y in the deck editor hides or shows the controller's hover details (this session only).
let padDetailsHidden = false;
// Stable ids for engine prompt objects, so the controller snap can tell prompts apart.
const padPromptIds = new WeakMap();
let padPromptCount = 0;
// A stable number for the current engine prompt object, so controller snapping can tell prompts apart.
function padPromptId() {
  const prompt = promptKey();
  if (!prompt || typeof prompt !== "object") return String(prompt);
  if (!padPromptIds.has(prompt)) padPromptIds.set(prompt, ++padPromptCount);
  return padPromptIds.get(prompt);
}
const padControl = installGamepad({
  enabled: padInputOn,
  screen: () => screen,
  phaseButton: () =>
    nextPhaseButton(app) ||
    [...app.querySelectorAll(".phases [data-phase]")].find(padUsable) ||
    null,
  options: () => {
    const el = [
      ...app.querySelectorAll('[data-do="duel-options"],[data-do="pause"]'),
    ].find(padUsable);
    if (el && !modal.open) el.click();
    else if (modal.dataset.duelOptionsPause === "1") window.androidBack();
  },
  chainStep: (dir) => {
    if (cpuViewer || !padUsable(document.getElementById("chain-toggle")))
      return;
    heldChainPrompt = null;
    chainMode = (
      dir > 0
        ? { always: "never", never: "sometimes", sometimes: "always" }
        : { never: "always", sometimes: "never", always: "sometimes" }
    )[chainMode];
    refreshChainToggle();
    if (!busy) {
      renderDuel();
      scheduleAI();
    }
  },
  shopButton: (name) =>
    [
      ...app.querySelectorAll(
        {
          buy: '[data-do="buy-selected"]',
          reroll: '[data-do="shop-reroll"]',
          next: '.shop-next[data-do="routes"]',
          deck: '[data-do="draft"]',
        }[name],
      ),
    ].find(padUsable) || null,
  autoPress: (el) =>
    screen === "characters" &&
    el.matches(".roster .portrait") &&
    !el.classList.contains("selected"),
  cursorClass: (el) =>
    el.matches(".roster .portrait")
      ? "pad-cursor-pointer"
      : el.matches(".save-slot")
        ? "pad-cursor-center"
        : "",
  cursorAnchor: (el) =>
    el.matches(".save-slot")
      ? el.querySelector(".slot-portrait")
      : el.matches(".reward.has-relic-chip")
        ? el.querySelector("span")
        : null,
  jump: (dir) =>
    screen !== "characters"
      ? null
      : dir > 0
        ? [...app.querySelectorAll('[data-do="choose-variant"]')]
            .filter(padUsable)
            .sort(
              (a, b) =>
                b.classList.contains("active") - a.classList.contains("active"),
            )[0] || null
        : app.querySelector(".roster .portrait.selected"),
  confirmJump: (el) =>
    screen === "characters" && el.matches(".roster .portrait")
      ? [...app.querySelectorAll('[data-do="new"]')].find(padUsable) || null
      : null,
  aButton: (top) =>
    top?.matches(".pack-theatre.all-revealed")
      ? [...top.querySelectorAll(".pack-next")].find(padUsable) || null
      : null,
  toggleDetails: () => {
    if (screen !== "draft" || modal.open) return false;
    padDetailsHidden = !padDetailsHidden;
    return true;
  },
  // A new chain prompt or zone/target pick puts the selection on a choice: the mandatory activation, else the one nearest the middle of the board.
  snap: () => {
    // The shop tour's coach floats over the shop: the selection starts on its Next button once, and stays free to roam.
    if (screen !== "duel") {
      const next = modal.open
        ? null
        : document.querySelector('.lesson-coach.shop-tour [data-tour="next"]');
      return next && padUsable(next) ? { key: "shop-tour", el: next } : null;
    }
    if (
      modal.open &&
      (modal.dataset.duelOptionsPause ||
        modal.querySelector(".inspect,.pile-inspection,.duel-log"))
    )
      return { key: null, el: null };
    // Every prompt counts: field targets and zones, chain cards, and cards or choices inside a selection window.
    const inWindow = modal.open,
      area = inWindow ? modal : app;
    let list = [
      ...area.querySelectorAll(
        inWindow
          ? "[data-target]"
          : ".reaction-available:not(.reaction-orb),.zone.selectable,.hand [data-field-target],.duel .prompt [data-target]",
      ),
    ].filter(padUsable);
    if (!list.length && inWindow)
      list = [...modal.querySelectorAll("[data-response]")]
        .filter(padUsable)
        .slice(0, 1);
    // A Heads/Tails call (Time Wizard and other coin calls) sits in the prompt over the board: start on its first choice.
    if (!list.length && !inWindow)
      list = [
        ...app.querySelectorAll(".duel .prompt .coin-call [data-response]"),
      ]
        .filter(padUsable)
        .slice(0, 1);
    // Any other choice in the prompt over the board starts on its first one too: Choose position, a declared card name or Type,
    // an effect, Yes/No (itch, lllVesperlll, Dec 12: the windows that open when effects and relics go off could not always be
    // used with a controller; the selection stayed on the hand). Cards to pick there are [data-target], above.
    if (!list.length && !inWindow)
      list = [...app.querySelectorAll(".duel .prompt [data-response]")]
        .filter(padUsable)
        .slice(0, 1);
    // The Battle Phase starts on your leftmost monster that can attack, not on the phase buttons (TacoDom on itch.io,
    // 2026-12-29); once per Battle Phase, so the selection stays free after it.
    if (!list.length && !inWindow) {
      const el = battlePhaseStart(app, engine, M);
      if (el) return { key: `battle|${snapshot?.turn}`, el };
    }
    if (!list.length) return null;
    const forced = list.find((el) => el.dataset.reactionForced !== undefined),
      box = (
        inWindow ? modal : app.querySelector(".mat")
      )?.getBoundingClientRect(),
      centerX = box ? box.left + box.width / 2 : innerWidth / 2,
      centerY = box ? box.top + box.height / 2 : innerHeight / 2,
      distance = (el) => {
        const rect = el.getBoundingClientRect();
        return Math.hypot(
          rect.left + rect.width / 2 - centerX,
          rect.top + rect.height / 2 - centerY,
        );
      };
    // One engine prompt can hold several picks (Change of Heart: its zone, then its target), so the choices are part of the key.
    return {
      key:
        padPromptId() +
        "|" +
        engine?.pending?.type +
        "|" +
        list
          .map(
            (el) =>
              el.dataset.zone ||
              el.dataset.target ||
              el.dataset.fieldTarget ||
              el.dataset.response ||
              "",
          )
          .join(","),
      el: forced || list.reduce((a, b) => (distance(b) < distance(a) ? b : a)),
    };
  },
  steer: (el, dx, dy, from) => {
    if (screen !== "duel" || dy <= 0 || !el.closest(".duel .phases"))
      return null;
    const centerX = from.left + from.width / 2;
    return (
      [...app.querySelectorAll('.mat [data-zone^="0,4,"]')]
        .filter(padUsable)
        .reduce((best, zone) => {
          const rect = zone.getBoundingClientRect(),
            distance = Math.abs(rect.left + rect.width / 2 - centerX);
          return !best || distance < best.d ? { el: zone, d: distance } : best;
        }, null)?.el || null
    );
  },
  // A duel prompt covers the board under it (the opponent's Deck sat under the Attribute choices).
  // So does a coach bubble (the shop tour, the tutorial duel): what lies under it can't be clicked either.
  covers: () =>
    [
      ...(screen === "duel" ? app.querySelectorAll(".duel .prompt") : []),
      ...document.querySelectorAll(".lesson-coach"),
    ].filter(padUsable),
  settingsButton: () =>
    [
      ...(modal.open ? modal : app).querySelectorAll('[data-do="settings"]'),
    ].find(padUsable) || null,
  // Start also starts a coin toss or dice roll that waits for its tap.
  confirm: () =>
    (!modal.open && padTossStart()) ||
    [
      ...(modal.open ? modal : app).querySelectorAll(
        "button.duel-confirm,button.reaction-confirm",
      ),
    ].find(padUsable) ||
    null,
  // The "Press to start" toss overlay covers the board; the controller stays on it until it is pressed (duel-presentation.js waitForTossStart).
  hold: () => padTossStart(),
  // What each button does on this screen, for the controller legend; null hides it.
  // "Inspect" shows only on something X can open, and the tab / page buttons only where the screen has tabs or pages.
  legend: (top, focus) => {
    if (!padLegendOn()) return null;
    // A names the button it presses there (Next pack, or Continue after the last one).
    if (top?.matches(".pack-theatre"))
      return top.classList.contains("all-revealed")
        ? [
            [
              "a",
              [...top.querySelectorAll(".pack-next")]
                .find(padUsable)
                ?.textContent.trim() || "Next pack",
            ],
            ...(focus?.matches(".pack-summary-card,[data-inspect]")
              ? [["x", "Inspect"]]
              : []),
            ["b", "Close"],
          ]
        : [
            ["a", "Reveal"],
            ["b", "Close"],
          ];
    const area = top || app,
      look = focus?.closest(
        "[data-inspect],[data-preview],[data-pick],[data-hand],[data-zone],[data-pile],[data-shop-item],[data-id],[data-code],[data-relic],[data-enemy-relic],[data-curse],[data-pack],.cardbtn",
      )
        ? [["x", "Inspect"]]
        : [];
    const tabs = area.querySelector(
        '[role="tablist"] [role="tab"],.draft-tabs [data-draft-tab],.collection-nav button',
      )
        ? [[["lb", "rb"], "Tabs"]]
        : [],
      pages = area.querySelector("[data-page-list],.card-nav-next")
        ? [[["lt", "rt"], "Page"]]
        : [];
    if (top)
      return screen === "duel" && !modal.dataset.duelOptionsPause
        ? [
            ["a", "Select"],
            ...look,
            ...tabs,
            ...pages,
            ["start", "Confirm"],
            ["b", "Cancel"],
          ]
        : [["a", "Select"], ...look, ...tabs, ...pages, ["b", "Close"]];
    if (screen === "title")
      return !focus || focus.matches(".menu-card")
        ? [
            ["dpad", "Browse"],
            ["a", "Open"],
          ]
        : [
            ["a", "Select"],
            ["b", "Back"],
          ];
    if (screen === "characters")
      return [
        ["a", "Choose"],
        ["rb", "Variants"],
        ["lb", "Roster"],
        ["start", "Start run"],
        ["select", "Settings"],
        ["b", "Back"],
      ];
    if (screen === "shop")
      return [
        ["a", "Select"],
        ["x", "Info"],
        ["rb", "Buy"],
        ["lb", "Reroll"],
        ["start", "Next duel"],
        ["select", "Edit deck"],
      ];
    if (screen === "draft")
      return [
        ["a", "Add / remove"],
        ["x", "Inspect"],
        ["y", padDetailsHidden ? "Show details" : "Hide details"],
        ...tabs,
        ["start", "Next duel"],
        ["select", "Settings"],
      ];
    if (screen === "routes")
      return [
        ["a", "Select"],
        ["select", "Settings"],
        ["b", "Back"],
      ];
    if (screen === "duel")
      return [
        ["a", "Select"],
        ["b", "Cancel"],
        ["x", "Inspect"],
        ["y", "Phases"],
        [["lb", "rb"], "Chain mode"],
        ["start", "Confirm"],
        ["select", "Options"],
      ];
    if (screen === "loading") return null;
    return [
      ["a", "Select"],
      ...look,
      ...tabs,
      ...pages,
      ...(app.querySelector('[data-do="settings"]')
        ? [["select", "Settings"]]
        : []),
      ["b", "Back"],
    ];
  },
  // A deck that is still short offers to fill itself (deck-fill) from the same arrow; Start did nothing then.
  startButton: () =>
    [
      ...app.querySelectorAll(
        screen === "characters"
          ? '[data-do="new"]'
          : screen === "draft"
            ? ".draft-next"
            : ":not(*)",
      ),
    ].find(padUsable) || null,
  carousel: () =>
    screen === "title" && titleMotion && !modal.open
      ? {
          center: [...app.querySelectorAll(".menu-card")].reduce(
            (best, el) =>
              !best ||
              Math.abs(el.dataset.distance) < Math.abs(best.dataset.distance)
                ? el
                : best,
            null,
          ),
          step: (dir) => action(dir > 0 ? "menu-next" : "menu-prev"),
          owns: (el) => !!el?.closest?.(".menu-card"),
          up: () => app.querySelector('[data-do="patch-notes"]'),
        }
      : null,
  // B steps back from the screens a main-menu card opens, from the Online submenu, and from the opponent screen.
  screenBack: () => {
    if (modal.open || busy) return false;
    if (closeRevealQuestion({ refocus: true })) return true;
    const tour = document.querySelector(
      '.lesson-coach.shop-tour [data-tour="close"]',
    );
    if (tour && padUsable(tour)) {
      tour.click();
      return true;
    }
    if (screen === "duel-bets" && duelBets) {
      duelBets.back();
      return true;
    }
    if (screen === "title" && menuPage !== "main") {
      action("main-menu");
      return true;
    }
    if (
      screen === "routes" &&
      ["shop", "draft"].includes(previousScreen) &&
      !(previousScreen === "shop" && state.run && !shopOpen(state.run))
    ) {
      go(previousScreen);
      return true;
    }
    if (screen === "settings") {
      action("settings-back");
      return true;
    }
    if (screen === "cpu" && cpuViewer) {
      cpuViewer.back();
      return true;
    }
    if (collectionDeckEditor) {
      collectionDeckEditor.back();
      return true;
    }
    if (
      ["characters", "collection", "stats", "achievements"].includes(screen)
    ) {
      go("title");
      return true;
    }
    // Online lobbies and rooms (Tag, Draft, Ultimate Collector) leave like Android's Back: a room asks before it exits.
    if (screen === "tag" && tagUI) {
      void tagUI.action("exit", { dataset: {} });
      return true;
    }
    // Every other menu screen (Cosmetics, the tutorial list, the gallery) leaves like Escape does.
    const leave = escapeTarget();
    if (leave) {
      leave();
      return true;
    }
    return false;
  },
  inspect: (el) => inspectElement(el),
  // B closes the open window like Escape does. It went through androidBack, whose guard against Android's duplicate Back
  // press (padBackAt) also dropped the controller's own, so B closed nothing but card windows (found 2026-12-10).
  back: (dialogEl) => {
    if (dialogEl.classList.contains("replay-upload-reminder")) {
      dialogEl.close();
      return;
    }
    if (dialogEl === modal) {
      const leave = escapeTarget();
      if (leave) {
        leave();
        if (screen === "duel") scheduleAI();
      }
      return;
    }
    if (dialogEl.dispatchEvent(new Event("cancel", { cancelable: true })))
      dialogEl.close();
  },
  // Where a screen or window seen for the first time starts: the first opponent, your hand, the open tab, a window's main button.
  home: (top) => {
    if (top)
      return (
        [
          ...top.querySelectorAll('.primary:not([data-do="close"]),.pack-open'),
        ].find(padUsable) || null
      );
    if (screen === "routes")
      return (
        [...app.querySelectorAll('.routes [data-do="start"]')].find(
          padUsable,
        ) || null
      );
    if (screen === "shop")
      return (
        [...app.querySelectorAll("[data-shop-item]")].find(padUsable) || null
      );
    if (screen === "duel") {
      const hand = [...app.querySelectorAll(".hand [data-hand]")].filter(
        padUsable,
      );
      return hand[hand.length >> 1] || null;
    }
    if (screen === "loading")
      return app.querySelector(".startup-choice button");
    return (
      [
        ...app.querySelectorAll(
          '[role="tab"][aria-selected="true"],.collection-nav button.primary',
        ),
      ].find(padUsable) || null
    );
  },
  // RB / LB: the next and previous tab (Settings, Collection, Stats, the deck editor's card kinds, windows with tabs).
  tabs: (dir, from) => !busy && stepTab(dir, from),
  // RT / LT: the next and previous page (a screen of the Collection's list, the card window's Previous / Next).
  // Returns the tile to select, if the page has one.
  page: (dir) => {
    if (busy) return null;
    if (modal.open)
      pressVisible(dir > 0 ? ".card-nav-next" : ".card-nav-prev", modal);
    return turnCollectionPage(dir);
  },
});

installMouseDetails(
  app,
  (el) => {
    if (modal.open || !content) return null;
    // The opponent screen's packs have their own card (route-relic-hover.js); both showed at once (Eriko, Dec 27).
    if (el.closest(".encounter-pack")) return null;

    let id = Number(el.dataset.preview || el.dataset.id),
      run = tagUI?.view?.run || state.run;

    // Hover details of a pack: name and description.
    const packDetails = (pid) => {
      const pack = packInfo(pid);
      return pack?.randomized
        ? `<h3>${esc(pack.name)}</h3><p>${esc(RANDOM_PACK_TEXT)}</p>`
        : pack
          ? `<h3>${esc(pack.name)}</h3><p class="pack-summary pack-details" data-no-i18n>${boosterDescriptionHtml(pack)}</p>`
          : null;
    };

    if (el.closest(".duel") && (el.dataset.relic || el.dataset.enemyRelic)) {
      const key = el.dataset.relic || el.dataset.enemyRelic,
        a = content.artifacts[key];
      if (!a) return null;
      const enemy = !!el.dataset.enemyRelic;
      return `<h3>${enemy ? "Opponent relic: " : ""}${esc(a[0])}</h3>${!enemy && relicNegated(key) ? "<p>Negated this duel.</p>" : ""}<p>${esc(a[2])}</p>`;
    }

    if (el.dataset.curse) {
      const key = el.dataset.curse;
      return content.curses[key]
        ? `<h3>${esc(content.curses[key][0])}</h3><p>${esc(curseDescription(content, key, run?.challenge_level || 0))}</p>`
        : null;
    }

    const packId =
      el.dataset.pack ||
      el.getAttribute("src")?.match(/^assets\/packs\/(.+)\.jpg$/)?.[1];

    if (packId) return packDetails(packId);

    if (el.matches(".product-art")) {
      const item = run?.shop?.[Number(el.dataset.shopItem)];
      if (!item) return null;

      if (item.kind === "mod") return modShopInfo(item);
      if (item.kind === "artifact") {
        const a = content.artifacts[item.id];
        return a
          ? `<h3>${esc(a[0])}</h3><p>${esc(a[2])}</p>${pureChaosMarkup(item.id)}${fusionHint(content, item.id, { link: false })}`
          : null;
      }

      if (item.kind === "pack") return packDetails(item.id);

      if (item.kind !== "single") return null;
      id = Number(item.id);
    }

    let cardInfo = card(id);
    if (!cardInfo) return null;

    const index =
        el.dataset.pick ??
        (el.dataset.tag === "card" ? el.dataset.index : null),
      mod = index == null ? null : run?.card_mods?.[index];

    if (index != null) cardInfo = modifiedCard(cardInfo, run, index);

    return `${cardFacts(cardInfo)}<p class="mouse-details-effect">${esc(displayCardText(cardInfo.desc))}</p>${addedArchetypeLines(cardInfo)}`;
  },
  () =>
    !(
      padDetailsHidden &&
      screen === "draft" &&
      document.documentElement.classList.contains("pad-active")
    ),
);

document.addEventListener("change", (e) => {
  if (e.target.matches("[data-preload-visuals]"))
    setPreloadVisualPreference(e.target.checked);
});

// A finished duel may upload even while its end screen is still up; only a duel in progress waits.
deviceBackup.setSlot(cloudSlot);
deviceBackup.setUploadGuard(
  () =>
    saveOwner.active() && // Dec 24: a copy that gave up the save uploads nothing
    (screen !== "duel" || duelEnding || !!engine?.finished) &&
    tagUI?.view?.phase !== "duel",
);

document.addEventListener("change", (e) => {
  if (e.target.id !== "cloud-saves-enabled") return;
  deviceBackup.setEnabled(e.target.checked);
  localStorage.setItem(CLOUD_ASKED, "true");
  renderSettings();
  if (e.target.checked) {
    queueCloudSave();
    showCloudCode("Cloud save is on. Your code:", { fresh: true });
  }
});

// Capture before draft/duel context-menu handlers so closing never selects underneath.

document.addEventListener(
  "contextmenu",
  (e) => {
    if (
      e.pointerType === "touch" ||
      performance.now() - lastTouchAt < 2500 ||
      !rightClickCloses() ||
      !modal.querySelector(".inspect,.pile-inspection")
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeDialog();
  },
  true,
);

// The relics a Free Duel's opponent was given, one row each (Options › Opponent relics).
const opponentRelicRows = (ids) =>
  `<div class="active-modifier-list">${ids
    .map((id) => {
      const [name, , text] = content.artifacts[id],
        art = content.artifactInfo[id]?.art;
      return `<section class="panel active-modifier-row"><div class="active-modifier-art">${art ? relicArtwork(relicImage(art)) : `<span class="modifier-generic-icon">${relicEyeIcon}</span>`}</div><div class="active-modifier-copy"><h3>${esc(name)}</h3><p>${esc(text)}</p></div></section>`;
    })
    .join("")}</div>`;
// The relics the opponent holds in this duel, repeats included: its own, a Free Duel's or a mirrored set.
function opponentRelicList() {
  const run = state.run || {};
  return [
    run.opponent_relic,
    ...(run.opponent_relics || []),
    ...((run.curses || []).includes("relic_mirror")
      ? run.mirrored_relics || []
      : []),
  ].filter((id) => content.artifactInfo[id]);
}
const opponentRelicCopies = (id) =>
  opponentRelicList().filter((other) => other === id).length;
// The duel's relic rail: the opponent's relics and the curses, a VS divider, then your relics (user, Dec 23: option C of
// the five looks, so the two sides never read as one group). The divider shows only when both sides have something.
function duelRelicRail() {
  const theirs = duelCurseMarkup(),
    yours = relicIndicatorMarkup(),
    divider =
      theirs && ownedRelics().length
        ? '<div class="relic-rail-vs" aria-hidden="true">VS</div>'
        : "";
  return theirs + divider + yours;
}
// Strip on the duel screen with the active curses and opponent relics.
function duelCurseMarkup() {
  const run = state.run || {},
    enemies = [...new Set(opponentRelicList())];
  return run.curses?.length || enemies.length
    ? `<div class="active-curse-strip" aria-label="Active curses and opponent relics">${curseIcons(content, run.curses || [])}${enemies.map((enemy) => `<button data-do="active-curses" data-enemy-relic="${enemy}" aria-label="Opponent relic: ${esc(content.artifacts[enemy]?.[0])}">${relicArtwork(relicImage(content.artifactInfo[enemy].art))}</button>`).join("")}</div>`
    : "";
}
// Replaces WebAssembly.instantiateStreaming/compileStreaming with versions that read the whole response as bytes first (works where streaming compilation is not available or fussy).
function wasmFromBytes() {
  const wasm = globalThis.WebAssembly;
  if (!wasm || wasm.__fromBytes) return;
  wasm.__fromBytes = true;
  // The response's whole body.
  const bytes = async (source) => (await source).arrayBuffer();
  wasm.instantiateStreaming = async (source, imports) =>
    wasm.instantiate(await bytes(source), imports);
  wasm.compileStreaming = async (source) => wasm.compile(await bytes(source));
}

// Optional dual-screen/read-only run export adapter. Keep game commands and saves in the stock UI.
let dualSelection = null,
  dualRunCache = null,
  dualRunIdentity = "",
  dualRunSerial = 0;
function dualScope() {
  return JSON.stringify([
    screen,
    state?.run?.started_at,
    state?.run?.round,
    state?.run?.loop,
  ]);
}
function dualCard(id, r = null, index = null, live = null) {
  const base = card(id);
  if (!base?.data) return null;
  const copy = r && index !== null && Number(r.pool[index]) === Number(id);
  const c = copy ? modifiedCard(base, r, index) : base,
    monster = !!(Number(c.data.type) & 1);
  const stats =
    copy && monster ? deckStats(base, r, index, content.artifactInfo) : null;
  const names = archetypeNames(
    base,
    (content?.archetypes || []).map((a) => [a.setcode, a.name]),
  );
  return cardRecord(
    { ...c, desc: displayCardText(c.desc) },
    {
      stats,
      art: `assets/cards/${id}.jpg`,
      names,
      limit: r ? cardLimit(r, base) : null,
      live,
    },
  );
}
function dualOffer(r, x) {
  if (!x || x.sold || restockLocked(r, x)) return null;
  let row = null;
  if (x.kind === "single") row = dualCard(x.id, r);
  if (x.kind === "pack") {
    const p = packInfo(x.id);
    if (p)
      row = {
        name: p.name,
        type: "Booster pack",
        text: packSummary(content, p.id),
        art: "assets/packs/" + x.id + ".jpg",
      };
  }
  if (x.kind === "artifact") {
    const a = content.artifacts[x.id],
      art = content.artifactInfo[x.id]?.art;
    if (a)
      row = {
        name: a[0],
        type: "Relic",
        text: a[2],
        art: art ? relicImage(art) : "",
      };
  }
  if (x.kind === "deck")
    row = {
      name: x.name,
      type: "Collection deck",
      text: "Adds to collection, not the current run.",
    };
  return row?.name
    ? {
        ...row,
        price: payCost(r, x.price),
        currency: lpPay(r) ? "LP" : "coins",
        affordable: canPay(r, x.price),
      }
    : null;
}
function dualVisibleOffers(r) {
  // Read only actual rendered stock, never unrevealed stock or a future reward.
  if (screen !== "shop" || r.cursed_offer || !shopOpen(r) || modal.open)
    return [];
  const indices = [
    ...new Set(
      [...app.querySelectorAll(".product-art[data-shop-item]")]
        .filter((el) => !el.closest("[hidden]"))
        .map((el) => Number(el.dataset.shopItem)),
    ),
  ];
  return indices.map((i) => dualOffer(r, r.shop?.[i])).filter(Boolean);
}
function dualReadSelection(event) {
  if (
    !dualActive ||
    !["draft", "shop", "routes", "collection", "characters"].includes(screen)
  )
    return;
  if (event.type === "pointerover" && event.pointerType !== "mouse") return;
  const el = event.target.closest?.(
    "[data-pick],[data-inspect],[data-preview],[data-shop-item]",
  );
  if (!el || el.closest("[hidden]")) return;
  const r = state?.run,
    index = el.dataset.pick == null ? null : Number(el.dataset.pick);
  let row = null;
  if (el.closest("[data-shop-item]") && screen === "shop")
    row = dualOffer(
      r,
      r.shop?.[Number(el.closest("[data-shop-item]").dataset.shopItem)],
    );
  if (!row) {
    const id =
      index !== null
        ? r?.pool?.[index]
        : el.dataset.inspect || el.dataset.preview;
    if (id) row = dualCard(id, index !== null ? r : null, index);
  }
  if (row) dualSelection = { scope: dualScope(), row };
}
// Listening starts and stops with the companion (dual-screen-host.js onActive): one screen costs nothing.
var dualActive = false; // var: runSnapshotButton reads it, and a header can draw before this line runs.
function dualSelectionListeners(on) {
  on = !!on;
  if (on === dualActive) return;
  dualActive = on;
  if (["draft", "shop", "routes"].includes(screen)) queueMicrotask(render);
  for (const name of ["pointerdown", "pointerover", "focusin", "click"])
    on
      ? document.addEventListener(name, dualReadSelection, true)
      : document.removeEventListener(name, dualReadSelection, true);
  if (!on) dualSelection = null;
}
function dualRunData(r, ch) {
  const stamp = JSON.stringify([
    r.pool,
    r.selected,
    deckStatsKey(r),
    r.deck_rules,
    r.variant,
  ]);
  if (dualRunCache?.owner === r && dualRunCache.stamp === stamp)
    return dualRunCache.data;
  const rows = r.pool.map((id, i) => dualCard(id, r, i));
  const data = {
    deck: groupCards(r.selected.map((i) => rows[i])),
    inventory: groupCards(rows),
    minimum: deckMinimum(r, ch),
    maximum: deckMaximum(r, ch),
    extraLimit: r.deck_rules?.extra ?? 15,
    copyRules: copyLimitText(r),
    readOnlyDeck: fixedDeck(r, ch),
  };
  dualRunCache = { owner: r, stamp, data };
  return data;
}
const dualThumbnail = createThumbnails();
// The second screen's data, with a small picture for a selected card whose own one it cannot read (a mod's card).
function readDualSnapshot(full = false) {
  const c = collectDualSnapshot(full);
  if (!c.selected?.name) return c;
  const small = dualThumbnail(
    c.selected.id
      ? standardImage(c.selected.id)
      : app.querySelector(".duel > .inspection img")?.getAttribute("src"),
  );
  return small ? { ...c, selected: { ...c.selected, art: small } } : c;
}
function collectDualSnapshot(full) {
  const c = { screen };
  // Online/Tag/Hotseat: a card reader only, using the original player-visible inspection.
  // No online engine state, deck/hand inventory, graveyard or copy export flows through the companion.
  if (!content || !state) return { screen: "unavailable" };
  if (
    tagUI ||
    (screen === "duel" &&
      (snapshot?.tag ||
        engine?.tagFacade ||
        sandbox?.tag ||
        sandbox?.setup?.bothSides))
  )
    return screen === "duel"
      ? { screen: "online-duel", selected: visibleInspection(app) }
      : { screen: "unavailable" };
  if (screen === "duel") {
    if (!snapshot?.players || snapshot.players.length !== 2)
      return { screen: "duel" };
    const [own, enemy] = snapshot.players;
    const zone = previewLocation
      ? {
          [L.HAND]: "hand",
          [L.MZONE]: "monsters",
          [L.SZONE]: "spells",
          [L.GRAVE]: "grave",
          [L.REMOVED]: "banished",
        }[previewLocation[1]]
      : null;
    let selection = null;
    if (zone) {
      const [p, , seq] = previewLocation,
        x = snapshot.players[p]?.[zone]?.[seq];
      if (
        x?.code === preview &&
        (p === 0 || zone === "grave" || (zone !== "hand" && x.position & 5))
      )
        selection = dualCard(x.code, null, null, x);
    } else {
      // No address: allow only a card already visible to the local player.
      const visible = [
        ...(own.hand || []),
        ...(own.monsters || []),
        ...(own.spells || []),
        ...(own.grave || []),
        ...[...(enemy.monsters || []), ...(enemy.spells || [])].filter(
          (x) => x && x.position & 5 && !x.masked,
        ),
        ...(enemy.grave || []),
      ];
      const x = visible.find((x) => x?.code === preview);
      if (x) selection = dualCard(x.code, null, null, x);
    }
    Object.assign(
      c,
      duelProjection(snapshot, {
        describe: (id, x) => dualCard(id, null, null, x),
        selected: selection,
        logs: engine?.logs,
        phase: phaseName(snapshot.phase),
        identity: String(engine?.presentationDuel || ""),
      }),
    );
    // Read the already-rendered relic/curse labels. No new engine queries.
    for (const el of app.querySelectorAll(
      ".active-relic-strip button[aria-label],.active-curse-strip button[aria-label]",
    ))
      c.activeEffects.push({
        name: el.getAttribute("aria-label"),
        text: el.getAttribute("title") || "",
        owner: "Duel",
      });
  } else if (dualSelection?.scope === dualScope())
    c.selected = dualSelection.row;
  const r = state.run;
  if (
    r &&
    !sandbox &&
    !lesson &&
    ["draft", "shop", "routes", "duel"].includes(screen) &&
    Array.isArray(r.pool) &&
    Array.isArray(r.selected)
  ) {
    const ch = character();
    const identity = JSON.stringify([r.started_at, r.slot, r.character]);
    if (identity !== dualRunIdentity) {
      dualRunIdentity = identity;
      dualRunSerial++;
    }
    c.runKey = dualRunSerial;
    // Use campaign's actual copy rules and per-copy stats, not a planner's estimates.
    const data = dualRunData(r, ch);
    c.character = ch?.name;
    c.gold = r.gold;
    if (screen !== "duel") c.lp = r.lp;
    c.relics = (r.artifacts || [])
      .map((id) => content.artifacts[id])
      .filter(Boolean)
      .map((a) => ({ name: a[0], text: a[2] }));
    Object.assign(c, data);
    c.offers = dualVisibleOffers(r);
    if (screen === "shop" && r.cursed_offer)
      c.rewards = [...app.querySelectorAll(".cursed-options article")].map(
        (el) => el.innerText.trim(),
      );
    if (!full) {
      // Lower panel gets a bounded catalog view; export is a fresh complete snapshot.
      if (c.inventory.length > 240) {
        c.inventory = c.inventory.slice(0, 240);
        c.inventoryTruncated = true;
      }
      // Keep the core panel usable even with unusually verbose modded card text.
      while (c.inventory.length > 0 && JSON.stringify(c).length > 300000) {
        c.inventory = c.inventory.slice(0, Math.floor(c.inventory.length / 2));
        c.inventoryTruncated = true;
      }
    }
  }
  return c;
}
// Dual screens (Settings › Display since Dec 19; Gameplay before). Android: DualScreenCompanion.java, any device with a second screen,
// off until turned on; dual-screen handhelds get a one-time question on the main menu (askDualScreens, Dec 19). Desktop browsers with two monitors: a popup on the other one (dual-screen-web.js),
// remembered in this browser only. One screen: the switch is hidden and nothing else runs.
const DUAL_SCREENS_KEY = "ygo-dual-screens";
const DUAL_NOTICES = {
  blocked:
    "The browser blocked the second-screen window. Allow pop-ups for this site, then try again.",
  denied: "Drag the second-screen window to your other monitor.",
  closed: "Second screen closed. You can open it again in Settings.",
};
const dualBridge =
  window.RogueDualNative ||
  (typeof window.getScreenDetails === "function"
    ? createWebBridge({
        load: () => {
          try {
            return localStorage.getItem(DUAL_SCREENS_KEY) === "1";
          } catch {
            return false;
          }
        },
        save: (on) => {
          try {
            localStorage.setItem(DUAL_SCREENS_KEY, on ? "1" : "0");
          } catch {}
        },
        notify: (kind) => {
          if (DUAL_NOTICES[kind]) toast(DUAL_NOTICES[kind]);
        },
        changed: () => refreshDualScreenSetting(),
      })
    : null);
function dualScreenSetting() {
  const b = dualBridge;
  if (!b?.supported?.()) return "";
  const on = !!b.enabled();
  return `<div class="dual-screen-setting" data-dual-screen-row>${settingToggle("Dual screens", "Shows card details, your run and the duel on your other screen.", "data-dual-screen", on)}${b.web && on && !b.open() ? `<div class="set-row"><span class="set-text"><small>The second-screen window is closed.</small></span><button type="button" data-dual-screen-open>Open second screen</button></div>` : ""}</div>`;
}
// A screen plugged in or removed, or the web window opened or closed: redraw the switch where it is shown.
function refreshDualScreenSetting() {
  askDualScreens();
  const rows = [...document.querySelectorAll("[data-dual-screen-row]")];
  if (!rows.length) {
    if (
      screen === "settings" &&
      settingsTab === "display" &&
      !modal.open &&
      dualBridge?.supported?.()
    )
      renderSettings();
    return;
  }
  const markup = dualScreenSetting();
  for (const row of rows) row.outerHTML = markup;
  markSettings();
}
// Dual screens start off (user, Dec 19). On a device with a built-in second panel (the ones that used to turn it on by
// themselves, like the AYN Thor), the main menu asks once whether to turn it on. Monitors, casts and desktop browsers
// never ask: the Settings switch is enough there.
const DUAL_ASKED_KEY = "ygo-dual-screens-asked";
// var: the main menu can draw before this line runs; nothing asks until the startup notices are done (dualAskReady).
var dualAskReady = false,
  dualAskWaiting = false;
function askDualScreens() {
  if (!dualAskReady || dualAskWaiting) return;
  const b = dualBridge;
  if (!b || b.web || screen !== "title") return;
  try {
    if (
      !b.supported() ||
      !b.builtIn?.() ||
      b.enabled() ||
      localStorage.getItem(DUAL_ASKED_KEY)
    )
      return;
  } catch {
    return;
  }
  // After the other first-start windows (cloud save, Firefox, sound), like they wait for each other.
  if (modal.open) {
    dualAskWaiting = true;
    modal.addEventListener(
      "close",
      () =>
        setTimeout(() => {
          dualAskWaiting = false;
          askDualScreens();
        }, 300),
      { once: true },
    );
    return;
  }
  try {
    localStorage.setItem(DUAL_ASKED_KEY, "1");
  } catch {}
  dialog(
    "Dual screens",
    `<p>${esc("This device has a second screen. Turn on dual screens to see card details, your run and the duel on it?")}</p><p class="muted">${esc("You can change this any time in Settings › Display.")}</p><div class="choices dual-screen-ask"><button type="button" data-dual-ask="later">${esc("Not now")}</button><button type="button" data-dual-ask="on">${esc("Turn on")}</button></div>`,
  );
}
document.addEventListener("click", (e) => {
  const choice = e.target.closest?.("[data-dual-ask]")?.dataset.dualAsk;
  if (!choice) return;
  e.preventDefault();
  modal.close();
  if (choice === "on") {
    dualBridge?.setEnabled(true);
    toast("Dual screens on.");
  }
});
document.addEventListener("change", (e) => {
  if (e.target.matches("input[data-dual-screen]"))
    dualBridge?.setEnabled(e.target.checked);
});
document.addEventListener("click", (e) => {
  if (e.target.closest?.("[data-dual-screen-open]")) {
    e.preventDefault();
    dualBridge?.reopen?.();
  }
});
// Web: a page load cannot open a window by itself. A second-screen window left open says hello within a few seconds;
// otherwise the player's next click (a real one: a controller's cannot open windows) opens it again.
if (dualBridge?.web && dualBridge.enabled() && dualBridge.supported())
  setTimeout(() => {
    if (!dualBridge.enabled() || dualBridge.open()) return;
    const again = (e) => {
      if (!e.isTrusted) return;
      document.removeEventListener("click", again, true);
      if (dualBridge.enabled() && dualBridge.supported() && !dualBridge.open())
        dualBridge.reopen();
    };
    document.addEventListener("click", again, true);
  }, 8000);
document.addEventListener("click", (e) => {
  if (!e.target.closest?.("[data-copy-run-snapshot]")) return;
  e.preventDefault();
  showSnapshotExport(readDualSnapshot, copyText);
});
installDualScreen({
  read: readDualSnapshot,
  copyText,
  bridge: dualBridge,
  translate: tr,
  language: currentLanguage,
  onActive: dualSelectionListeners,
  onDisplays: refreshDualScreenSetting,
});
