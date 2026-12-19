const API_URL = 'https://adl2000-api.nicolasmintjens.workers.dev';
const STORAGE_KEY = 'adl2000Player';

// Supabase public client configuration. The publishable key is safe for browser use;
// all data access is still restricted by the database's Row Level Security policies.
const SUPABASE_URL = 'https://thmakwipijcekntuhjwu.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_2Jx9vhJzXVDtjSE5BGXW6w_6Sv4nKkB';
const supabaseClient = window.supabase?.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

const APP_VERSION = '22';
const APP_VERSION_STORAGE_KEY = 'adl2000AppVersion';

const screens = {
  welcome: document.getElementById('welcomeScreen'),
  admin: document.getElementById('adminScreen'),
  select: document.getElementById('playerSelectScreen'),
  home: document.getElementById('homeScreen'),
  stand: document.getElementById('standScreen'),
  calendar: document.getElementById('calendarScreen'),
  matchday: document.getElementById('matchdayScreen'),
  series: document.getElementById('seriesScreen'),
  more: document.getElementById('moreScreen'),
  tspChanges: document.getElementById('tspChangesScreen'),
  messages: document.getElementById('messagesScreen'),
  messageSettings: document.getElementById('messageSettingsScreen'),
  messageChat: document.getElementById('messageChatScreen'),
  records: document.getElementById('recordsScreen'),
  playerStats: document.getElementById('playerStatsScreen'),
  matchDetail: document.getElementById('matchDetailScreen'),
  teamDetail: document.getElementById('teamDetailScreen'),
  venues: document.getElementById('venuesScreen'),
  liveScores: document.getElementById('liveScoresScreen')
};

const bottomNav = document.getElementById('bottomNav');

let spelers = [];
let currentPlayer = null;
let authUser = null;
let supabaseAuthUser = null;
let activeSupabaseDeviceId = null;
let deviceSessionHeartbeatTimer = null;
let deviceSessionHeartbeatBusy = false;
let authProcessingPromise = null;
let authProcessingUserId = null;
let passwordRecoveryMode = false;
let activeAuthUserId = null;
let availableRegisterPlayers = [];
let selectedRegisterPlayer = null;
let adminReturnScreen = 'home';
let overviewCache = {};
let calendarCache = {};
let calendarMode = 'team';
let calendarStatusFilter = 'all';
let matchdayWeek = null;
let matchdayDivision = null;
let matchdayLatestWeek = null;
let selectedSeries = null;
let standMode = 'ploegen';
let seriesStandMode = 'ploegen';
let playerSelectMode = 'change';
let viewedPlayer = null;
let matchDetailReturn = 'home';
let selectedRecordType = 'kortste';
let selectedRecordCategory = '13-19';
let playerStatsMode = 'season';
let playerStatsRenderCache = null;
let messageActiveFilter = 'all';
let selectedDemoConversationId = null;
let liveMessageConversations = [];
let activeMessageConversation = null;
let activeMessageChannel = null;
let inboxMessageChannel = null;
let contactSearchTimer = null;
let tspChangesItems = [];
let tspChangesLoaded = false;
let tspChangesLoading = false;

init();


function init() {
  buildSeriesButtons();
  bindNavigation();
  bindPlayerSearch();
  bindMoreMenu();
  bindCalendarMode();
  bindMatchdayNavigation();
  bindMatchdayDivision();
  bindStandMode();
  bindMatchDetail();
  bindLiveScores();
  registerServiceWorker();
  showAppUpdateMessage();
  bindAuthControls();
  bindMessagingControls();
  initializeAuth();
}


const AUTH_DEVICE_KEY_KEY = 'adl2000SupabaseDeviceKey';
const VAPID_PUBLIC_KEY = 'BNA30PnLy8jIp3IZFYAQputtCPfJQOSIuECDztmI1mX1Hqbh16Fc7spv39_BcBQQxddSlzmvRKVQfuazY2W84QQ';
const DEVICE_SESSION_HEARTBEAT_MS = 2 * 60 * 1000;

function authMessage(message, kind = '') {
  const box = document.getElementById('authStatus');
  if (!box) return;
  box.textContent = message;
  box.className = `auth-status ${kind}`.trim();
}

function adminMessage(message, kind = '') {
  const box = document.getElementById('adminStatus');
  if (!box) return;
  box.textContent = message;
  box.className = `auth-status ${kind}`.trim();
}

function getDeviceKey() {
  let deviceKey = localStorage.getItem(AUTH_DEVICE_KEY_KEY);
  if (!deviceKey) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    deviceKey = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(AUTH_DEVICE_KEY_KEY, deviceKey);
  }
  return deviceKey;
}

function stopDeviceSessionHeartbeat() {
  if (deviceSessionHeartbeatTimer) {
    clearInterval(deviceSessionHeartbeatTimer);
    deviceSessionHeartbeatTimer = null;
  }
  document.removeEventListener('visibilitychange', handleDeviceSessionVisibilityChange);
  window.removeEventListener('focus', refreshDeviceSessionLease);
  deviceSessionHeartbeatBusy = false;
}

function startDeviceSessionHeartbeat() {
  stopDeviceSessionHeartbeat();
  deviceSessionHeartbeatTimer = window.setInterval(() => {
    void refreshDeviceSessionLease();
  }, DEVICE_SESSION_HEARTBEAT_MS);
  document.addEventListener('visibilitychange', handleDeviceSessionVisibilityChange);
  window.addEventListener('focus', refreshDeviceSessionLease);
}

function handleDeviceSessionVisibilityChange() {
  if (document.visibilityState === 'visible') {
    void refreshDeviceSessionLease();
  }
}

async function refreshDeviceSessionLease() {
  if (!supabaseClient || !activeSupabaseDeviceId || !authUser?.id || deviceSessionHeartbeatBusy) return;

  deviceSessionHeartbeatBusy = true;
  try {
    const { error } = await supabaseClient.rpc('acquire_or_refresh_device_session', {
      p_device_id: activeSupabaseDeviceId
    });
    if (error) throw error;
  } catch (error) {
    console.warn('ADL2000-sessie kon niet worden vernieuwd:', error);
    const message = String(error?.message || '');
    if (/maximaal twee toestellen|niet geregistreerd of werd ingetrokken|Goedgekeurde login vereist/i.test(message)) {
      stopDeviceSessionHeartbeat();
      try {
        await supabaseClient.auth.signOut({ scope: 'local' });
      } catch (signOutError) {
        console.warn('Lokale afmelding na sessiecontrole mislukte:', signOutError);
      }
      showOnly('welcome');
      authMessage(message || 'Je ADL2000-sessie is beëindigd. Meld opnieuw aan.', 'error');
    }
    // Bij een tijdelijke netwerkfout blijft de huidige sessie lokaal staan.
    // De volgende heartbeat probeert opnieuw; de serverlease verloopt na 15 minuten.
  } finally {
    deviceSessionHeartbeatBusy = false;
  }
}

function bindAuthControls() {
  document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
  document.getElementById('forgotPasswordButton')?.addEventListener('click', handleForgotPassword);
  document.getElementById('passwordRecoveryForm')?.addEventListener('submit', handlePasswordRecovery);
  document.getElementById('showRegisterButton')?.addEventListener('click', showRegistrationForm);
  document.getElementById('backToLoginButton')?.addEventListener('click', showLoginForm);
  document.getElementById('registerPlayerSearch')?.addEventListener('input', () => {
    selectedRegisterPlayer = null;
    const selected = document.getElementById('selectedRegisterPlayer');
    if (selected) selected.hidden = true;
    renderRegisterPlayerResults();
  });
  document.getElementById('registerForm')?.addEventListener('submit', handleRegistration);
  document.getElementById('refreshPendingButton')?.addEventListener('click', loadPendingAccounts);
  document.getElementById('adminLogoutButton')?.addEventListener('click', logOut);
  document.getElementById('adminContinueButton')?.addEventListener('click', continueToNormalApp);
}

async function initializeAuth() {
  showOnly('welcome');
  if (!supabaseClient) {
    authMessage('De Supabase-client kon niet geladen worden. Controleer je internetverbinding en herlaad de pagina.', 'error');
    return;
  }

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      passwordRecoveryMode = true;
      setTimeout(showPasswordRecoveryForm, 0);
    } else if (passwordRecoveryMode && event === 'USER_UPDATED') {
      // Keep the password recovery form visible until the user saves the new password.
      return;
    } else if (session?.user && ['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) {
      setTimeout(() => processSupabaseUser(session.user), 0);
    } else if (event === 'SIGNED_OUT') {
      resetAuthenticatedState();
      showOnly('welcome');
      authMessage('Je bent afgemeld.');
    }
  });

  authMessage('Je aanmeldstatus wordt gecontroleerd...', 'loading');
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    authMessage(`Aanmeldstatus kon niet worden gecontroleerd: ${error.message}`, 'error');
    return;
  }
  if (passwordRecoveryMode || isPasswordRecoveryUrl()) {
    passwordRecoveryMode = true;
    showPasswordRecoveryForm();
  } else if (data.session?.user) {
    await processSupabaseUser(data.session.user);
  } else {
    authMessage('Meld je aan met je e-mailadres en wachtwoord.');
  }
}

async function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById('loginUsername').value.trim().toLowerCase();
  const password = document.getElementById('loginPassword').value;
  const button = document.getElementById('loginButton');
  if (!email || !password) {
    authMessage('Vul je e-mailadres en wachtwoord in.', 'error');
    return;
  }
  if (!supabaseClient) {
    authMessage('Supabase is momenteel niet bereikbaar.', 'error');
    return;
  }

  button.disabled = true;
  button.textContent = 'Bezig met aanmelden...';
  authMessage('Je wordt aangemeld...', 'loading');
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    document.getElementById('loginPassword').value = '';
    await processSupabaseUser(data.user, true);
  } catch (error) {
    authMessage(supabaseAuthErrorMessage(error), 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Aanmelden';
  }
}

function isPasswordRecoveryUrl() {
  const queryType = new URLSearchParams(window.location.search).get('type');
  const hashType = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('type');
  return queryType === 'recovery' || hashType === 'recovery';
}

function showPasswordRecoveryForm() {
  showOnly('welcome');
  document.getElementById('loginForm').hidden = true;
  document.getElementById('registerForm').hidden = true;
  document.getElementById('passwordRecoveryForm').hidden = false;
  authMessage('Stel hieronder je nieuwe wachtwoord in.', 'loading');
}

async function handleForgotPassword() {
  const emailInput = document.getElementById('loginUsername');
  const email = emailInput.value.trim().toLowerCase();
  if (!email) {
    authMessage('Vul eerst je e-mailadres in. Daarna kun je een herstelmail aanvragen.', 'error');
    emailInput.focus();
    return;
  }
  if (!supabaseClient) {
    authMessage('Supabase is momenteel niet bereikbaar.', 'error');
    return;
  }

  const button = document.getElementById('forgotPasswordButton');
  button.disabled = true;
  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname
    });
    if (error) throw error;
    authMessage('Wanneer dit e-mailadres bij ADL2000 bekend is, ontvang je een e-mail met een link om je wachtwoord opnieuw in te stellen.', 'success');
  } catch (error) {
    authMessage(supabaseAuthErrorMessage(error), 'error');
  } finally {
    button.disabled = false;
  }
}

async function handlePasswordRecovery(event) {
  event.preventDefault();
  const password = document.getElementById('recoveryPassword').value;
  const confirmation = document.getElementById('recoveryPasswordConfirm').value;
  const button = document.getElementById('recoveryPasswordButton');
  if (password.length < 10) {
    authMessage('Je nieuwe wachtwoord moet minstens 10 tekens bevatten.', 'error');
    return;
  }
  if (password !== confirmation) {
    authMessage('De wachtwoorden komen niet overeen.', 'error');
    return;
  }

  button.disabled = true;
  button.textContent = 'Wachtwoord opslaan...';
  try {
    const { error } = await supabaseClient.auth.updateUser({ password });
    if (error) throw error;
    passwordRecoveryMode = false;
    await supabaseClient.auth.signOut({ scope: 'local' });
    document.getElementById('passwordRecoveryForm').reset();
    showLoginForm();
    authMessage('Je wachtwoord is gewijzigd. Je kunt nu aanmelden met je nieuwe wachtwoord.', 'success');
  } catch (error) {
    authMessage(supabaseAuthErrorMessage(error), 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Wachtwoord opslaan';
  }
}

function supabaseAuthErrorMessage(error) {
  const message = String(error?.message || 'Onbekende fout.');
  if (/email not confirmed/i.test(message)) return 'Bevestig eerst je e-mailadres via de e-mail die Supabase heeft verstuurd.';
  if (/invalid login credentials/i.test(message)) return 'E-mailadres of wachtwoord is niet correct.';
  if (/user already registered/i.test(message)) return 'Er bestaat al een account met dit e-mailadres. Meld je aan.';
  return message;
}

async function loadOwnProfile(userId) {
  let result;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    result = await supabaseClient
      .from('profiles')
      .select('id,email,display_name,role,status,player_id,player_name,team_name,division,created_at,approved_at')
      .eq('id', userId)
      .maybeSingle();
    if (result.error) throw result.error;
    if (result.data) return result.data;
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  throw new Error('Je ADL2000-profiel kon niet worden aangemaakt. Meld je opnieuw aan of neem contact op met de beheerder.');
}

async function claimPlayerFromMetadata(user, profile) {
  const selected = user.user_metadata?.adl_player;
  if (!selected || profile.player_id || profile.role !== 'player') return profile;

  // De browser stuurt uitsluitend het ADL-speler-ID door.
  // De Edge Function controleert dit ID opnieuw bij de officiële ADL-Worker
  // en gebruikt pas daarna de afgeschermde service-role databasefunctie.
  const { error } = await supabaseClient.functions.invoke('claim-player', {
    body: {
      player_id: String(selected.id || '')
    }
  });
  if (error) throw error;
  return await loadOwnProfile(user.id);
}

async function registerSupabaseDevice() {
  const deviceKey = getDeviceKey();
  const label = `${navigator.platform || 'Browser'} – ADL2000`;
  const { data, error } = await supabaseClient.rpc('register_current_device', {
    p_device_key: deviceKey,
    p_device_label: label
  });
  if (error) throw error;
  if (!data) throw new Error('Supabase gaf geen toestel-ID terug.');

  // Device registrations are unlimited. A separate renewable lease limits
  // simultaneous logged-in devices to two.
  activeSupabaseDeviceId = data;
  const { error: sessionError } = await supabaseClient.rpc('acquire_or_refresh_device_session', {
    p_device_id: activeSupabaseDeviceId
  });
  if (sessionError) {
    activeSupabaseDeviceId = null;
    throw sessionError;
  }

  startDeviceSessionHeartbeat();
  return data;
}

async function processSupabaseUser(user, force = false) {
  if (!user || !supabaseClient) return;
  if (!force && authUser?.id === user.id && authUser.profileLoaded) return;
  if (!force && authProcessingUserId === user.id && authProcessingPromise) return authProcessingPromise;

  authProcessingUserId = user.id;
  authProcessingPromise = (async () => {
    authMessage('Je ADL2000-account wordt gecontroleerd...', 'loading');
    try {
      let profile = await loadOwnProfile(user.id);
      profile = await claimPlayerFromMetadata(user, profile);

      authUser = {
        id: user.id,
        email: user.email || profile.email || '',
        role: profile.role,
        status: profile.status,
        profile,
        profileLoaded: true
      };
      supabaseAuthUser = user;
      activeAuthUserId = user.id;

      if (profile.status === 'rejected' || profile.status === 'disabled') {
        showOnly('welcome');
        authMessage(profile.status === 'rejected'
          ? 'Je registratie is afgewezen. Neem contact op met de ADL2000-beheerder.'
          : 'Je ADL2000-account is uitgeschakeld. Neem contact op met de beheerder.', 'error');
        return;
      }

      if (profile.status !== 'approved') {
        showOnly('welcome');
        authMessage('Je e-mailadres is gekoppeld. Je registratie wacht nog op goedkeuring door de ADL2000-beheerder.', 'loading');
        addApprovalRefreshButton();
        return;
      }

      await registerSupabaseDevice();

      if (profile.role === 'admin') {
        // Beheerder heeft bewust geen ADL-spelerkoppeling.
        currentPlayer = loadSavedPlayer();
        adminReturnScreen = 'home';
        updateAdminMenuVisibility();
        headerSubtitle.textContent = currentPlayer
          ? `${currentPlayer.team} · Afdeling ${currentPlayer.afdeling}`
          : 'Beheer ADL2000';
        await loadPendingAccounts();
        showOnly('admin');
        return;
      }

      if (profile.role !== 'player' || !profile.player_id) {
        showOnly('welcome');
        authMessage('Je account heeft nog geen ADL-spelerkoppeling. Neem contact op met de beheerder.', 'error');
        return;
      }

      currentPlayer = {
        id: String(profile.player_id),
        naam: profile.player_name || profile.display_name || 'ADL-speler',
        team: profile.team_name || '',
        afdeling: profile.division || '',
        tsp: '–'
      };

      // Verrijk de opgeslagen koppeling met de actuele gegevens uit de officiële ADL-bron.
      try {
        const response = await fetch(`${API_URL}/?type=spelers`, { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json();
          const found = (Array.isArray(data.spelers) ? data.spelers : [])
            .find(player => String(player.id) === String(profile.player_id));
          if (found) currentPlayer = found;
        }
      } catch (error) {
        console.warn('Actuele ADL-spelersgegevens konden niet worden opgehaald:', error);
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPlayer));
      overviewCache = {};
      calendarCache = {};
      updateAdminMenuVisibility();
      fillPlayerData();
      await showMainScreen('home');
      startInboxRealtime();
    } catch (error) {
      console.error('Supabase-authenticatie:', error);
      stopDeviceSessionHeartbeat();
      showOnly('welcome');
      const message = error.message || 'Aanmelden is niet gelukt.';
      if (/maximaal twee toestellen/i.test(message)) {
        // Never revoke the user's other devices when this device is denied.
        try {
          await supabaseClient.auth.signOut({ scope: 'local' });
        } catch (signOutError) {
          console.warn('Lokale afmelding na geweigerde sessie mislukte:', signOutError);
        }
        showOnly('welcome');
        authMessage(message, 'error');
      } else {
        authMessage(message, 'error');
      }
    }
  })();

  try {
    await authProcessingPromise;
  } finally {
    authProcessingPromise = null;
    authProcessingUserId = null;
  }
}

function addApprovalRefreshButton() {
  const box = document.getElementById('authStatus');
  if (!box || document.getElementById('refreshApprovalButton')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'refreshApprovalButton';
  button.className = 'secondary-button';
  button.textContent = 'Goedkeuringsstatus controleren';
  button.style.marginTop = '12px';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const { data, error } = await supabaseClient.auth.getUser();
      if (error) throw error;
      await processSupabaseUser(data.user, true);
    } catch (error) {
      authMessage(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
  box.appendChild(button);
}

function resetAuthenticatedState() {
  stopDeviceSessionHeartbeat();
  activeSupabaseDeviceId = null;
  authUser = null;
  supabaseAuthUser = null;
  activeAuthUserId = null;
  currentPlayer = null;
  liveMessageConversations = [];
  activeMessageConversation = null;
  if (activeMessageChannel) supabaseClient?.removeChannel(activeMessageChannel);
  if (inboxMessageChannel) supabaseClient?.removeChannel(inboxMessageChannel);
  activeMessageChannel = null;
  inboxMessageChannel = null;
  updateAdminMenuVisibility();
  overviewCache = {};
  calendarCache = {};
  headerSubtitle.textContent = '';
}

async function enterAuthenticatedApp(user) {
  // Compatibility wrapper for the existing navigation code.
  await processSupabaseUser(user, true);
}

function updateAdminMenuVisibility() {
  const button = document.getElementById('adminDashboardButton');
  if (button) button.hidden = authUser?.role !== 'admin';
}

async function continueToNormalApp() {
  if (authUser?.role !== 'admin') return;
  if (!currentPlayer) {
    await openPlayerSelect('admin-context');
    return;
  }
  fillPlayerData();
  await showMainScreen(adminReturnScreen || 'home');
}

async function openAdminDashboard(returnScreen = 'home') {
  if (authUser?.role !== 'admin') return;
  adminReturnScreen = returnScreen;
  updateAdminMenuVisibility();
  showOnly('admin');
  await loadPendingAccounts();
}

function showRegistrationForm() {
  document.getElementById('loginForm').hidden = true;
  document.getElementById('registerForm').hidden = false;
  authMessage('Vul je gebruikersnaam, e-mailadres en wachtwoord in en kies jouw ADL-speler.');
  loadAvailableRegisterPlayers();
}

function showLoginForm() {
  document.getElementById('registerForm').hidden = true;
  document.getElementById('passwordRecoveryForm').hidden = true;
  document.getElementById('loginForm').hidden = false;
  selectedRegisterPlayer = null;
  document.getElementById('registerForm').reset();
  document.getElementById('selectedRegisterPlayer').hidden = true;
  authMessage('Meld je aan met je e-mailadres en wachtwoord.');
}

async function loadAvailableRegisterPlayers() {
  const status = document.getElementById('registerPlayerStatus');
  const resultsBox = document.getElementById('registerPlayerResults');
  const selectedBox = document.getElementById('selectedRegisterPlayer');
  const searchInput = document.getElementById('registerPlayerSearch');

  status.textContent = 'Beschikbare ADL-spelers laden...';
  resultsBox.innerHTML = '';
  selectedRegisterPlayer = null;
  selectedBox.hidden = true;

  try {
    const [playersResponse, claimedResponse] = await Promise.all([
      fetch(`${API_URL}/?type=spelers`, { cache: 'no-store' }),
      supabaseClient.rpc('get_claimed_player_ids')
    ]);
    if (!playersResponse.ok) throw new Error(`ADL-spelers konden niet geladen worden (HTTP ${playersResponse.status}).`);
    if (claimedResponse.error) throw claimedResponse.error;
    const playerData = await playersResponse.json();
    const allPlayers = Array.isArray(playerData.spelers) ? playerData.spelers : [];
    const claimedIds = new Set((claimedResponse.data || []).map(row => String(row.player_id)));
    availableRegisterPlayers = allPlayers.filter(player => !claimedIds.has(String(player.id)));

    const oldProfile = loadSavedPlayer();
    const oldPlayerId = oldProfile?.id == null ? '' : String(oldProfile.id);
    const matchingOldPlayer = oldPlayerId
      ? availableRegisterPlayers.find(player => String(player.id) === oldPlayerId)
      : null;

    if (matchingOldPlayer) {
      selectedRegisterPlayer = matchingOldPlayer;
      selectedBox.textContent = `We vonden je vorige ADL2000-profiel op dit toestel: ${matchingOldPlayer.naam} · ${matchingOldPlayer.team} · Afdeling ${matchingOldPlayer.afdeling}. Dit profiel is alvast geselecteerd. Wil je een andere speler kiezen? Zoek hieronder een andere naam.`;
      selectedBox.hidden = false;
      status.textContent = 'Je vorige spelerskeuze is herkend. Controleer of dit jouw profiel is.';
      searchInput.value = '';
      return;
    }

    status.textContent = oldPlayerId
      ? 'Je vorige spelerskeuze is niet meer beschikbaar. Zoek hieronder jouw speler.'
      : `${availableRegisterPlayers.length} spelers beschikbaar. Zoek jouw naam.`;
    renderRegisterPlayerResults();
  } catch (error) {
    status.textContent = `Spelers konden niet geladen worden: ${error.message}`;
  }
}

function renderRegisterPlayerResults() {
  const input = document.getElementById('registerPlayerSearch');
  const resultsBox = document.getElementById('registerPlayerResults');
  const status = document.getElementById('registerPlayerStatus');
  if (!input || !resultsBox || !status) return;
  resultsBox.innerHTML = '';
  const term = normalize(input.value.trim());
  if (term.length < 2) {
    if (availableRegisterPlayers.length) status.textContent = 'Typ minstens 2 letters om jouw speler te zoeken.';
    return;
  }
  const results = availableRegisterPlayers.filter(player =>
    normalize(`${player.naam} ${player.team} ${player.afdeling}`).includes(term)
  ).slice(0, 25);
  status.textContent = results.length ? `${results.length} resultaat/resultaten` : 'Geen beschikbare speler gevonden.';
  results.forEach(player => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'player-result';
    button.innerHTML = `<span class="player-result-name">${esc(player.naam)}</span><span class="player-result-info">${esc(player.team)} · Afdeling ${esc(player.afdeling)} · TSP ${esc(player.tsp)}</span>`;
    button.addEventListener('click', () => {
      selectedRegisterPlayer = player;
      const selected = document.getElementById('selectedRegisterPlayer');
      selected.textContent = `Gekozen speler: ${player.naam} · ${player.team} · Afdeling ${player.afdeling}`;
      selected.hidden = false;
      status.textContent = 'Speler geselecteerd. Je kunt je registratie aanvragen.';
      resultsBox.innerHTML = '';
    });
    resultsBox.appendChild(button);
  });
}

async function handleRegistration(event) {
  event.preventDefault();
  const button = document.getElementById('registerButton');
  const username = document.getElementById('registerUsername').value.trim();
  const email = document.getElementById('registerEmail').value.trim().toLowerCase();
  const password = document.getElementById('registerPassword').value;

  if (!username || username.length < 3) {
    authMessage('Je gebruikersnaam moet minstens 3 tekens bevatten.', 'error');
    return;
  }
  if (!email) {
    authMessage('Een e-mailadres is verplicht. Je gebruikt dit om later aan te melden.', 'error');
    return;
  }
  if (!selectedRegisterPlayer) {
    authMessage('Selecteer eerst jouw ADL-speler uit de lijst.', 'error');
    return;
  }
  if (password.length < 10) {
    authMessage('Je wachtwoord moet minstens 10 tekens bevatten.', 'error');
    return;
  }

  button.disabled = true;
  button.textContent = 'Aanvraag versturen...';
  authMessage('Je account wordt aangemaakt...', 'loading');
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: username,
          adl_player: {
            id: String(selectedRegisterPlayer.id),
            naam: selectedRegisterPlayer.naam,
            team: selectedRegisterPlayer.team,
            afdeling: selectedRegisterPlayer.afdeling
          }
        },
        emailRedirectTo: window.location.origin + window.location.pathname
      }
    });
    if (error) throw error;

    document.getElementById('registerForm').reset();
    const selectedName = selectedRegisterPlayer.naam;
    selectedRegisterPlayer = null;
    document.getElementById('selectedRegisterPlayer').hidden = true;

    if (data.session && data.user) {
      await processSupabaseUser(data.user, true);
      if (authUser?.status === 'pending') {
        authMessage(`Je account voor ${selectedName} is aangemaakt en wacht op goedkeuring door de beheerder.`, 'loading');
        addApprovalRefreshButton();
      }
    } else {
      showLoginForm();
      authMessage('Je account is aangemaakt. Open eerst de bevestigingsmail van Supabase. Daarna kun je aanmelden met je e-mailadres en wachtwoord; je spelerskeuze wordt automatisch gekoppeld.', 'success');
    }
  } catch (error) {
    authMessage(supabaseAuthErrorMessage(error), 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Registratie aanvragen';
  }
}

async function loadPendingAccounts() {
  const list = document.getElementById('pendingAccounts');
  if (!list || !supabaseClient || authUser?.role !== 'admin') return;
  list.innerHTML = '';
  adminMessage('Openstaande registraties laden...', 'loading');
  try {
    const { data, error } = await supabaseClient
      .from('profiles')
      .select('id,email,display_name,player_name,team_name,division,created_at')
      .eq('role', 'player')
      .eq('status', 'pending')
      .order('created_at', { ascending: true });
    if (error) throw error;
    const accounts = data || [];
    if (!accounts.length) {
      adminMessage('Er zijn momenteel geen openstaande registraties.', 'success');
      return;
    }
    adminMessage(`${accounts.length} registratie(s) wachten op goedkeuring.`);
    accounts.forEach(account => {
      const card = document.createElement('article');
      card.className = 'admin-account-card';
      const date = account.created_at ? new Date(account.created_at).toLocaleString('nl-BE') : '';
      card.innerHTML = `<div class="admin-account-details"><strong>${esc(account.player_name || 'Speler nog niet gekoppeld')}</strong><span>${esc(account.team_name || '')} · Afdeling ${esc(account.division || '')}</span><small>Account: ${esc(account.display_name || 'Onbekend')} · ${esc(account.email || 'E-mail niet beschikbaar')}</small><small>Aangevraagd: ${esc(date)}</small></div><div class="admin-account-actions"><button class="approve-button" type="button" data-action="approve">Goedkeuren</button><button class="reject-button" type="button" data-action="reject">Afwijzen</button></div>`;
      card.querySelectorAll('button[data-action]').forEach(actionButton => {
        actionButton.addEventListener('click', () => reviewAccount(account.id, actionButton.dataset.action, actionButton));
      });
      list.appendChild(card);
    });
  } catch (error) {
    adminMessage(error.message, 'error');
  }
}

async function reviewAccount(userId, action, button) {
  button.disabled = true;
  try {
    const status = action === 'approve' ? 'approved' : 'rejected';
    const { error } = await supabaseClient.rpc('admin_set_user_status', {
      p_user_id: userId,
      p_status: status
    });
    if (error) throw error;
    await loadPendingAccounts();
  } catch (error) {
    adminMessage(error.message, 'error');
    button.disabled = false;
  }
}

async function logOut() {
  if (activeMessageChannel) await supabaseClient?.removeChannel(activeMessageChannel);
  if (inboxMessageChannel) await supabaseClient?.removeChannel(inboxMessageChannel);
  activeMessageChannel = null;
  inboxMessageChannel = null;

  stopDeviceSessionHeartbeat();
  if (supabaseClient && activeSupabaseDeviceId) {
    try {
      const { error } = await supabaseClient.rpc('release_device_session', {
        p_device_id: activeSupabaseDeviceId
      });
      if (error) console.warn('Actieve ADL2000-sessie kon niet direct worden vrijgegeven:', error);
    } catch (error) {
      console.warn('Actieve ADL2000-sessie kon niet direct worden vrijgegeven:', error);
    }
  }

  try {
    if (supabaseClient) {
      // Local sign-out keeps other devices logged in.
      const { error } = await supabaseClient.auth.signOut({ scope: 'local' });
      if (error) throw error;
    }
  } catch (error) {
    console.warn('Afmelden bij Supabase lukte niet:', error);
  }
  resetAuthenticatedState();
  showLoginForm();
  authMessage('Je bent afgemeld.', 'success');
  showOnly('welcome');
}

function showOnly(name) {
  Object.entries(screens).forEach(([key, element]) => {
    if (element) element.hidden = key !== name;
  });

  document.querySelector('.app')?.classList.toggle('auth-locked', name === 'welcome');

  bottomNav.hidden =
  ![
    'home',
    'stand',
    'calendar',
    'matchday',
    'series',
    'more',
    'records',
    'playerStats',
    'tspChanges',
    'matchDetail',
    'teamDetail',
    'liveScores'
  ].includes(name);
}


async function showMainScreen(name) {
  if (!authUser) {
    showOnly('welcome');
    return;
  }
  if (!['player', 'admin'].includes(authUser.role)) {
    showOnly('welcome');
    return;
  }
  if (!currentPlayer) {
    if (authUser.role === 'admin') {
      await openPlayerSelect('admin-context');
    } else {
      showOnly('welcome');
    }
    return;
  }

  fillPlayerData();
  showOnly(name);

  document.querySelectorAll('.nav-item').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.nav === name
    );
  });

  if (name === 'home') {
    await loadOverview();
  }

  if (name === 'stand') {
    await loadStandScreen();
  }

  if (name === 'calendar') {
    await loadCalendar();
  }

  if (name === 'matchday') {
    await loadMatchday();
  }

  if (name === 'series') {
    renderSeriesSelector();
  }

  if (name === 'messages') {
    await openMessagesScreen();
  }

  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
}


function bindNavigation() {
  document.querySelectorAll('[data-nav]').forEach(button => {
    button.addEventListener('click', () => {
      showMainScreen(button.dataset.nav);
    });
  });

  document
    .getElementById('backButton')
    .addEventListener('click', () => {
      if (playerSelectMode === 'view' && currentPlayer) {
        showMainScreen('more');
      } else if (currentPlayer) {
        showMainScreen('more');
      } else {
        showOnly('welcome');
      }
    });
}


async function openPlayerSelect(mode = 'change') {
  playerSelectMode = mode;
  showOnly('select');

  const heading = document.querySelector(
    '#playerSelectScreen .section-heading h2'
  );
  const description = document.querySelector(
    '#playerSelectScreen .section-heading .muted'
  );

  if (heading) {
    heading.textContent =
      mode === 'view'
        ? 'Speler zoeken'
        : mode === 'admin-context'
          ? 'Kies een weergaveprofiel'
          : 'Kies je speler';
  }

  if (description) {
    description.textContent =
      mode === 'view'
        ? 'Zoek een speler om zijn volledige profiel te bekijken.'
        : mode === 'admin-context'
          ? 'Kies een ADL-speler om de gewone app op dit toestel te bekijken. Dit koppelt je beheerdersaccount niet aan die speler.'
          : 'Typ minstens twee letters van je naam.';
  }

  playerSearch.value = '';
  playerResults.innerHTML = '';
  playerSearch.focus();

  if (!spelers.length) {
    await loadPlayers();
  } else {
    playerSearchStatus.textContent =
      `${spelers.length} spelers beschikbaar`;
  }
}


async function loadPlayers() {
  playerSearchStatus.textContent = 'Spelers laden...';

  try {
    const response = await fetch(API_URL);

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data = await response.json();

    spelers =
      Array.isArray(data.spelers)
        ? data.spelers
        : [];

    playerSearchStatus.textContent =
      `${spelers.length} spelers beschikbaar`;

  } catch (error) {
    console.error(error);

    playerSearchStatus.textContent =
      'Spelers konden niet geladen worden.';
  }
}


function bindPlayerSearch() {
  playerSearch.addEventListener('input', () => {
    const term =
      normalize(playerSearch.value.trim());

    playerResults.innerHTML = '';

    if (term.length < 2) {
      playerSearchStatus.textContent =
        term.length
          ? 'Typ minstens 2 letters.'
          : `${spelers.length} spelers beschikbaar`;

      return;
    }

    const results = spelers
      .filter(player =>
        normalize(player.naam).includes(term)
      )
      .slice(0, 30);

    playerSearchStatus.textContent =
      results.length
        ? `${results.length} resultaat${results.length === 1 ? '' : 'en'}`
        : 'Geen spelers gevonden.';

    results.forEach(player => {
      const button =
        document.createElement('button');

      button.className =
        'player-result';

      button.innerHTML = `
        <span class="player-result-name">
          ${esc(player.naam)}
        </span>

        <span class="player-result-info">
          ${esc(player.team)}
          · Afdeling ${esc(player.afdeling)}
          · TSP ${esc(player.tsp)}
        </span>
      `;

      button.addEventListener(
        'click',
        () => {
          if (playerSelectMode === 'view') {
            openOtherPlayerStats(player);
          } else {
            selectPlayer(player);
          }
        }
      );

      playerResults.appendChild(button);
    });
  });
}


function selectPlayer(player) {
  currentPlayer = player;

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(player)
  );

  overviewCache = {};
  calendarCache = {};
  matchdayDivision = null;
  matchdayLatestWeek = null;
  standMode = 'ploegen';

  fillPlayerData();
  showMainScreen('home');
}


function loadSavedPlayer() {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY);

    return raw
      ? JSON.parse(raw)
      : null;

  } catch {
    return null;
  }
}


function fillPlayerData() {
  if (!currentPlayer) {
    return;
  }

  const firstName =
    cleanPlayerName(currentPlayer.naam)
      .split(' ')[0] ||
    currentPlayer.naam;

  headerSubtitle.textContent =
    `${currentPlayer.team} · Afdeling ${currentPlayer.afdeling}`;

  homeGreeting.textContent =
    `Hallo, ${firstName}`;

  homePlayerName.textContent =
    currentPlayer.naam;

  homeTeam.textContent =
    `${currentPlayer.team} · Afdeling ${currentPlayer.afdeling}`;

  homeTsp.textContent =
    currentPlayer.tsp;

  homeDivision.textContent =
    `Afdeling ${currentPlayer.afdeling}`;

  standDescription.textContent =
    `${currentPlayer.team} · Afdeling ${currentPlayer.afdeling}`;

  calendarDescription.textContent =
    `${currentPlayer.team} · Afdeling ${currentPlayer.afdeling}`;

  const matchdayDescription =
    document.getElementById('matchdayDescription');

  if (matchdayDescription) {
    matchdayDescription.textContent =
      `Afdeling ${currentPlayer.afdeling}`;
  }
}


function cleanPlayerName(name) {
  return String(name)
    .replace(
      /\s+-\s+(K|N|N\/F|N\/OG)(\s+-\s+(K|N|N\/F|N\/OG))*\s*$/i,
      ''
    )
    .trim();
}


function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}


function esc(value) {
  return String(value ?? '')
    .replace(
      /[&<>"']/g,
      character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[character])
    );
}


async function getOverview(
  afdeling = currentPlayer.afdeling,
  team = currentPlayer.team
) {
  const key =
    `${afdeling}|${team}`;

  if (overviewCache[key]) {
    return overviewCache[key];
  }

  const response = await fetch(
    `${API_URL}/?type=overzicht` +
    `&afdeling=${encodeURIComponent(afdeling)}` +
    `&team=${encodeURIComponent(team)}`
  );

  if (!response.ok) {
    throw new Error(
      `Overzicht ${response.status}`
    );
  }

  const data =
    await response.json();

  overviewCache[key] = data;

  return data;
}


async function loadOverview(renderFull = false) {
  if (!currentPlayer) {
    return;
  }

  try {
    if (!renderFull) {
      standSnippet.innerHTML =
        '<span class="muted">Stand laden...</span>';

      previousMatch.innerHTML =
        '<span class="muted">Wedstrijd laden...</span>';

      nextMatch.innerHTML =
        '<span class="muted">Wedstrijd laden...</span>';
    }

    const data =
      await getOverview();

    renderHomeStand(
      data.standRondTeam || []
    );

    renderMatch(
      previousMatch,
      data.laatsteWedstrijd,
      true
    );

    renderMatch(
      nextMatch,
      data.volgendeWedstrijd,
      false
    );

    if (renderFull) {
      await loadFullStand(
        data.actueleSpeelweek
      );
    }

  } catch (error) {
    console.error(error);

    if (!renderFull) {
      standSnippet.innerHTML =
        '<span class="muted">Overzicht kon niet geladen worden.</span>';
    } else {
      fullStand.innerHTML = `
        <div class="empty-state">
          <strong>Stand kon niet geladen worden</strong>
          <p>Probeer het later opnieuw.</p>
        </div>
      `;
    }
  }
}


function renderHomeStand(rows) {
  standSnippet.className =
    'home-stand';

  standSnippet.innerHTML = '';

  rows.forEach(row => {
    const element =
      document.createElement('div');

    element.className =
      'home-stand-row';

    if (
      normalize(row.ploeg) ===
      normalize(currentPlayer.team)
    ) {
      element.classList.add('my-team');
    }

    element.innerHTML = `
      <span class="home-stand-position">
        ${esc(row.positie)}
      </span>

      <span class="home-stand-team">
        ${esc(row.ploeg)}
      </span>

      <strong class="home-stand-points">
        ${esc(row.punten)}
      </strong>
    `;

    standSnippet.appendChild(element);
  });
}


function renderMatch(
  container,
  match,
  withScore
) {
  if (!match) {
    container.innerHTML =
      '<span class="muted">Geen wedstrijd gevonden.</span>';

    return;
  }

  const score =
    withScore &&
    match.thuisPunten !== undefined
      ? `
        <div class="match-score">
          ${esc(match.thuisPunten)}
          <span>–</span>
          ${esc(match.uitPunten)}
        </div>
      `
      : '';

  container.onclick = null;
  container.removeAttribute('role');
  container.removeAttribute('tabindex');

  if (
    withScore &&
    match.ontmoetingId &&
    match.speelweek
  ) {
    container.setAttribute('role', 'button');
    container.setAttribute('tabindex', '0');

    const openDetail = () =>
      openMatchDetail(
        currentPlayer.afdeling,
        match.speelweek,
        match.ontmoetingId,
        'home'
      );

    container.onclick = openDetail;
    container.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openDetail();
      }
    };
  } else {
    container.onkeydown = null;
  }

  container.innerHTML = `
    <div class="match-date">
      ${formatDate(match.datum)}
      ${match.speeldag ? ` · ${esc(match.speeldag)}` : ''}
    </div>

    <div class="match-teams">
      <strong>${esc(match.thuisploeg)}</strong>
      <span>tegen</span>
      <strong>${esc(match.uitploeg)}</strong>
    </div>

    ${score}

    ${
      match.lokaal
        ? `<div class="match-meta">${esc(match.lokaal)}</div>`
        : ''
    }
  `;
}


async function loadStandScreen() {
  const data = await getOverview();
  const week = data.actueleSpeelweek || 1;

  renderStandModeButtons();

  if (standMode === 'individueel') {
    await loadIndividualStand(week);
  } else {
    await loadFullStand(week);
  }
}


function renderStandModeButtons() {
  let controls =
    document.getElementById('standModeControls');

  if (!controls) {
    controls = document.createElement('div');
    controls.id = 'standModeControls';
    controls.className = 'series-actions';

    fullStand.parentNode.insertBefore(
      controls,
      fullStand
    );
  }

  controls.innerHTML = `
    <button
      class="${standMode === 'ploegen' ? 'primary-button' : 'secondary-button'}"
      data-stand-mode="ploegen"
      type="button"
    >
      Ploegen
    </button>

    <button
      class="${standMode === 'individueel' ? 'primary-button' : 'secondary-button'}"
      data-stand-mode="individueel"
      type="button"
    >
      Individueel
    </button>
  `;
}


function bindStandMode() {
  document.addEventListener('click', event => {
    const button =
      event.target.closest('[data-stand-mode]');

    if (!button) {
      return;
    }

    standMode =
      button.dataset.standMode;

    loadStandScreen();
  });
}


async function loadIndividualStand(week) {
  fullStand.innerHTML = `
    <div class="empty-state">
      <strong>Individuele stand laden...</strong>
    </div>
  `;

  try {
    const response = await fetch(
      `${API_URL}/?type=individueel` +
      `&afdeling=${encodeURIComponent(currentPlayer.afdeling)}` +
      `&speelweek=${encodeURIComponent(week)}`
    );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data =
      await response.json();

    renderIndividualStand(
      data.stand || []
    );

  } catch (error) {
    console.error(error);

    fullStand.innerHTML = `
      <div class="empty-state">
        <strong>Individuele stand kon niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}


function renderIndividualStand(rows) {
  const table =
    document.createElement('div');

  table.className =
    'individual-stand-table';

  table.innerHTML = `
    <div class="individual-stand-row individual-stand-header">
      <span>#</span>
      <span>Speler</span>
      <span>Ploeg</span>
      <span>TSP</span>
      <span>PTN</span>
      <span>BNS</span>
      <span>Totaal</span>
    </div>
  `;

  rows.forEach(row => {
    const element =
      document.createElement('div');

    element.className =
      'individual-stand-row';

    if (
      String(row.spelerId) ===
      String(currentPlayer.id)
    ) {
      element.classList.add('my-team');
    }

    element.innerHTML = `
      <span>${esc(row.positie)}</span>
      <span><strong>${esc(row.naam)}</strong></span>
      <span>${esc(row.ploeg)}</span>
      <span>${esc(row.tsp)}</span>
      <span>${formatStandNumber(row.ptn)}</span>
      <span>${formatStandNumber(row.bonus)}</span>
      <span><strong>${formatStandNumber(row.totaal)}</strong></span>
    `;

    table.appendChild(element);
  });

  fullStand.innerHTML = '';
  fullStand.appendChild(table);
}


function formatStandNumber(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return '';
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return esc(value);
  }

  return esc(
    number.toLocaleString(
      'nl-BE',
      {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
      }
    )
  );
}


async function loadFullStand(week) {
  fullStand.innerHTML = `
    <div class="empty-state">
      <strong>Stand laden...</strong>
    </div>
  `;

  const response = await fetch(
    `${API_URL}/?type=stand` +
    `&afdeling=${encodeURIComponent(currentPlayer.afdeling)}` +
    `&speelweek=${encodeURIComponent(week)}`
  );

  if (!response.ok) {
    throw new Error(response.status);
  }

  const data =
    await response.json();

  renderStand(
    data.stand || []
  );
}


function renderStand(rows) {
  const table =
    document.createElement('div');

  table.className =
    'stand-table stand-table-full';

  table.innerHTML = `
    <div class="stand-row stand-header">
      <span>#</span>
      <span>Ploeg</span>
      <span>GSP</span>
      <span>W</span>
      <span>V</span>
      <span>G</span>
      <span>Punten</span>
    </div>
  `;

  rows.forEach(row => {
    const element =
      document.createElement('div');

    element.className =
      'stand-row';

    if (
      normalize(row.ploeg) ===
      normalize(currentPlayer.team)
    ) {
      element.classList.add('my-team');
    }

    const won =
      row.gewonnen ??
      row.winst ??
      row.w ??
      '–';

    const lost =
      row.verloren ??
      row.verlies ??
      row.v ??
      '–';

    const drawn =
      row.gelijk ??
      row.g ??
      '–';

    element.innerHTML = `
      <span class="stand-position">
        ${esc(row.positie)}
      </span>

      <button
  class="stand-team team-link"
  type="button"
  data-team-name="${esc(row.ploeg)}"
>
  ${esc(row.ploeg)}
</button>

      <span class="stand-gsp">
        ${esc(row.gsp)}
      </span>

      <span>${esc(won)}</span>
      <span>${esc(lost)}</span>
      <span>${esc(drawn)}</span>

      <span class="stand-points">
        ${esc(row.punten)}
      </span>
    `;

const teamButton =
  element.querySelector('[data-team-name]');

if (teamButton) {
  teamButton.addEventListener('click', () => {
    openTeamDetail(
      currentPlayer.afdeling,
      row.ploeg,
      'stand'
    );
  });
}

    table.appendChild(element);
  });

  fullStand.innerHTML = '';
  fullStand.appendChild(table);
}

async function loadCalendar() {
  calendarContent.innerHTML = `
    <div class="empty-state">
      <strong>Kalender laden...</strong>
    </div>
  `;

  try {
    const afdeling =
      currentPlayer.afdeling;

    let calendar =
      calendarCache[afdeling];

    if (!calendar) {
      const response = await fetch(
        `${API_URL}/?type=kalender` +
        `&afdeling=${encodeURIComponent(afdeling)}`
      );

      if (!response.ok) {
        throw new Error(response.status);
      }

      const data =
        await response.json();

      calendar =
        data.kalender || [];

      calendarCache[afdeling] =
        calendar;
    }

    await renderCalendar(calendar);

  } catch (error) {
    console.error(error);

    calendarContent.innerHTML = `
      <div class="empty-state">
        <strong>Kalender kon niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}


async function renderCalendar(calendar) {
  let rows =
    calendarMode === 'team'
      ? calendar.filter(match =>
          normalize(match.thuisploeg) === normalize(currentPlayer.team) ||
          normalize(match.uitploeg) === normalize(currentPlayer.team)
        )
      : [...calendar];

  /*
   * Alleen bij "Mijn ploeg" voegen we de KVA-wedstrijden toe.
   * "Alle wedstrijden" blijft de gewone afdelingskalender.
   */
  if (calendarMode === 'team') {
    try {
      const koppelingResponse = await fetch(
        `${API_URL}/?type=kva` +
        `&team=${encodeURIComponent(currentPlayer.team)}`
      );

      if (koppelingResponse.ok) {
        const koppelingData =
          await koppelingResponse.json();

        const pouleNummer =
          koppelingData.gevonden &&
          koppelingData.koppeling
            ? koppelingData.koppeling.poule
            : null;

        if (pouleNummer) {
          const pouleResponse = await fetch(
            `${API_URL}/?type=kva` +
            `&poule=${encodeURIComponent(pouleNummer)}`
          );

          if (pouleResponse.ok) {
            const pouleData =
              await pouleResponse.json();

            const kvaWedstrijden =
              Array.isArray(pouleData.poule?.wedstrijden)
                ? pouleData.poule.wedstrijden
                    .filter(match =>
                      kvaTeamNaamKomtOvereen(
                        match.thuisploeg,
                        currentPlayer.team
                      ) ||
                      kvaTeamNaamKomtOvereen(
                        match.uitploeg,
                        currentPlayer.team
                      )
                    )
                    .map(match => ({
                      ...match,
                      isKva: true,
                      kvaPoule:
                        pouleData.poule.nummer
                    }))
                : [];

            rows.push(...kvaWedstrijden);
          }
        }

        /*
         * Voeg ook de KVA-knock-outwedstrijden van de eigen ploeg toe.
         * Lege toekomstige fases leveren gewoon geen wedstrijden op.
         */
        const kvaFaseSleutels = [
          'top16',
          'achtste',
          'kwart',
          'halve',
          'finale'
        ];

        const faseResultaten = await Promise.all(
          kvaFaseSleutels.map(async fase => {
            try {
              const response = await fetch(
                `${API_URL}/?type=kva` +
                `&fase=${encodeURIComponent(fase)}`
              );

              if (!response.ok) {
                return [];
              }

              const data = await response.json();
              const faseData = data.fase || null;

              if (!faseData || !Array.isArray(faseData.wedstrijden)) {
                return [];
              }

              return faseData.wedstrijden
                .filter(match =>
                  kvaTeamNaamKomtOvereen(
                    match.thuisploeg,
                    currentPlayer.team
                  ) ||
                  kvaTeamNaamKomtOvereen(
                    match.uitploeg,
                    currentPlayer.team
                  )
                )
                .map(match => ({
                  ...match,
                  isKva: true,
                  kvaFase: faseData.sleutel || fase,
                  kvaFaseNaam: faseData.naam || fase
                }));
            } catch (error) {
              console.error(
                `KVA-fase ${fase} kon niet aan de kalender toegevoegd worden:`,
                error
              );

              return [];
            }
          })
        );

        rows.push(...faseResultaten.flat());
      }
    } catch (error) {
      console.error(
        'KVA-kalender kon niet toegevoegd worden:',
        error
      );
      // De gewone kalender blijft werken als KVA tijdelijk faalt.
    }
  }

  const results = {};

  /*
   * Alleen de gewone competitiewedstrijden hebben hier een
   * ontmoetingId waarmee de bestaande uitslagenroute werkt.
   */
  const gewoneRows =
    rows.filter(match => !match.isKva);

  const weeks =
    [...new Set(
      gewoneRows.map(match => match.speelweek)
    )];

  await Promise.all(
    weeks.map(async week => {
      try {
        const response = await fetch(
          `${API_URL}/?type=uitslagen` +
          `&afdeling=${encodeURIComponent(currentPlayer.afdeling)}` +
          `&speelweek=${encodeURIComponent(week)}`
        );

        if (!response.ok) {
          return;
        }

        const data =
          await response.json();

        (data.uitslagen || [])
          .forEach(result => {
            results[
              String(result.ontmoetingId)
            ] = result;
          });

      } catch {
        // Een ontbrekende uitslag mag de kalender niet blokkeren.
      }
    })
  );

  /*
   * KVA: zolang de Worker geen gespeelde partijen/echte detaildata
   * teruggeeft, behandelen we 0,00 - 0,00 niet als een uitslag.
   */
  const kvaScoreGetal = value => {
    const getal =
      Number(
        String(value ?? '')
          .replace(',', '.')
      );

    return Number.isFinite(getal)
      ? getal
      : 0;
  };

  const kvaHeeftUitslag = match =>
    match.isKva &&
    (
      kvaScoreGetal(match.thuisPunten) !== 0 ||
      kvaScoreGetal(match.uitPunten) !== 0 ||
      (
        Array.isArray(match.partijen) &&
        match.partijen.length > 0
      )
    );

  const isPlayed = match =>
    match.isKva
      ? kvaHeeftUitslag(match)
      : Boolean(
          results[String(match.ontmoetingId)]
        );

  if (calendarStatusFilter === 'played') {
    rows = rows.filter(isPlayed);
  }

  if (calendarStatusFilter === 'upcoming') {
    rows = rows.filter(
      match => !isPlayed(match)
    );
  }

  /*
   * Gewone competitie gebruikt YYYY-MM-DD.
   * KVA gebruikt DD/MM. Beide worden naar een echte datum vertaald
   * zodat de wedstrijden chronologisch door elkaar staan.
   */
  const getCalendarDate = match => {
    if (!match.datum) {
      return new Date(8640000000000000);
    }

    if (match.isKva) {
      const value =
        String(match.datum).trim();

      const parts =
        value.match(
          /^(\d{1,2})\/(\d{1,2})$/
        );

      if (parts) {
        const day =
          Number(parts[1]);

        const month =
          Number(parts[2]);

        /*
         * Seizoen 2026-27:
         * juli-december = 2026
         * januari-juni = 2027.
         */
        const year =
          month >= 7
            ? 2026
            : 2027;

        return new Date(
          year,
          month - 1,
          day,
          12,
          0,
          0
        );
      }
    }

    return new Date(
      `${match.datum}T12:00:00`
    );
  };

  rows = [...rows].sort(
    (a, b) =>
      getCalendarDate(a) -
      getCalendarDate(b)
  );

  calendarContent.innerHTML = '';

  const filterControls =
    document.createElement('div');

  filterControls.className = 'series-actions';
  filterControls.innerHTML = `
    <button
      class="${calendarStatusFilter === 'all' ? 'primary-button' : 'secondary-button'}"
      data-calendar-status="all"
      type="button"
    >
      Alle
    </button>

    <button
      class="${calendarStatusFilter === 'played' ? 'primary-button' : 'secondary-button'}"
      data-calendar-status="played"
      type="button"
    >
      Gespeeld
    </button>

    <button
      class="${calendarStatusFilter === 'upcoming' ? 'primary-button' : 'secondary-button'}"
      data-calendar-status="upcoming"
      type="button"
    >
      Nog te spelen
    </button>
  `;

  calendarContent.appendChild(filterControls);

  if (!rows.length) {
    calendarContent.insertAdjacentHTML(
      'beforeend',
      `
        <div class="empty-state">
          <strong>Geen wedstrijden gevonden</strong>
        </div>
      `
    );

    return;
  }

  rows.forEach(match => {
    const result =
      match.isKva
        ? null
        : results[
            String(match.ontmoetingId)
          ];

    const card =
      document.createElement('article');

    card.className =
      'calendar-match';

    if (match.isKva) {
      card.classList.add('calendar-match-kva');
    }

    const isOwnMatch =
      match.isKva
        ? (
            kvaTeamNaamKomtOvereen(
              match.thuisploeg,
              currentPlayer.team
            ) ||
            kvaTeamNaamKomtOvereen(
              match.uitploeg,
              currentPlayer.team
            )
          )
        : (
            normalize(match.thuisploeg) ===
              normalize(currentPlayer.team) ||
            normalize(match.uitploeg) ===
              normalize(currentPlayer.team)
          );

    if (isOwnMatch) {
      card.classList.add('my-match');
    }

    const scoreHtml =
      match.isKva
        ? (
            kvaHeeftUitslag(match)
              ? `
                  <strong>
                    ${esc(match.thuisPunten)}
                    –
                    ${esc(match.uitPunten)}
                  </strong>
                `
              : '<strong>vs</strong>'
          )
        : (
            result
              ? `
                  <strong>
                    ${esc(result.thuisPunten)}
                    –
                    ${esc(result.uitPunten)}
                  </strong>
                `
              : '<strong>–</strong>'
          );

    const metaParts = [];

    if (match.lokaal) {
      metaParts.push(
        esc(match.lokaal)
      );
    }

    card.innerHTML = `
      <div class="calendar-date">
        ${
          match.isKva
            ? formatKvaDate(match.datum)
            : formatDate(match.datum)
        }
        ${
          match.isKva
            ? '<span class="calendar-kva-badge">KVA</span>'
            : ''
        }
      </div>

      <div class="calendar-teams">
        <span>${esc(match.thuisploeg)}</span>
        ${scoreHtml}
        <span>${esc(match.uitploeg)}</span>
      </div>

      ${
        metaParts.length
          ? `
              <div class="calendar-meta">
                ${metaParts.join(' · ')}
              </div>
            `
          : ''
      }
    `;

    if (
      !match.isKva &&
      result?.ontmoetingId
    ) {
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      const openDetail = () =>
        openMatchDetail(
          currentPlayer.afdeling,
          match.speelweek,
          result.ontmoetingId,
          'calendar'
        );

      card.addEventListener(
        'click',
        openDetail
      );

      card.addEventListener(
        'keydown',
        event => {
          if (
            event.key === 'Enter' ||
            event.key === ' '
          ) {
            event.preventDefault();
            openDetail();
          }
        }
      );
    }

    calendarContent.appendChild(card);
  });
}

function bindCalendarMode() {
  document
    .querySelectorAll('[data-calendar-mode]')
    .forEach(button => {
      button.addEventListener('click', () => {
        calendarMode =
          button.dataset.calendarMode;

        document
          .querySelectorAll('[data-calendar-mode]')
          .forEach(item => {
            item.classList.toggle(
              'active',
              item === button
            );
          });

        loadCalendar();
      });
    });

  document.addEventListener('click', event => {
    const button =
      event.target.closest('[data-calendar-status]');

    if (!button) {
      return;
    }

    calendarStatusFilter =
      button.dataset.calendarStatus;

    loadCalendar();
  });
}



function bindMatchdayDivision() {
  const container = document.getElementById('matchdayDivision');
  if (!container) return;

  container.querySelectorAll('[data-matchday-division]').forEach(button => {
    button.addEventListener('click', async () => {
      const gekozen = button.dataset.matchdayDivision;
      if (gekozen === matchdayDivision) return;
      matchdayDivision = gekozen;
      matchdayLatestWeek = null;
      matchdayWeek = null;
      renderMatchdayDivision();
      await loadMatchday();
    });
  });
}

function renderMatchdayDivision() {
  const container = document.getElementById('matchdayDivision');
  const gekozen = matchdayDivision || currentPlayer.afdeling;
  if (container) {
    container.querySelectorAll('[data-matchday-division]').forEach(button => {
      const actief = button.dataset.matchdayDivision === gekozen;
      button.classList.toggle('active', actief);
      button.setAttribute('aria-pressed', String(actief));
    });
  }
  const description = document.getElementById('matchdayDescription');
  if (description) description.textContent = `Afdeling ${gekozen}`;
}

function bindMatchdayNavigation() {
  const previousButton =
    document.getElementById('matchdayPreviousWeek');
  const nextButton =
    document.getElementById('matchdayNextWeek');

  if (previousButton) {
    previousButton.addEventListener('click', async () => {
      if (!Number.isFinite(matchdayWeek) || matchdayWeek <= 1) {
        return;
      }

      matchdayWeek -= 1;
      await loadMatchday(matchdayWeek);
    });
  }

  if (nextButton) {
    nextButton.addEventListener('click', async () => {
      if (!Number.isFinite(matchdayWeek)) {
        return;
      }

      const maxWeek = matchdayLatestWeek || 30;

      if (matchdayWeek >= maxWeek) {
        return;
      }

      matchdayWeek += 1;
      await loadMatchday(matchdayWeek);
    });
  }
}

async function findLatestPlayedMatchdayWeek(afdeling = matchdayDivision || currentPlayer.afdeling) {
  /*
   * Speeldag volgt de huidige kalenderweek:
   * maandag 00:00 t/m zondag 23:59.
   *
   * Staat er in die week een gewone competitiewedstrijd,
   * dan tonen we de speelweek waartoe die wedstrijd behoort,
   * ongeacht of de eigen ploeg al gespeeld heeft.
   */
  let calendar =
    calendarCache[afdeling];

  if (!calendar) {
    const response = await fetch(
      `${API_URL}/?type=kalender` +
      `&afdeling=${encodeURIComponent(afdeling)}`
    );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data =
      await response.json();

    calendar =
      Array.isArray(data.kalender)
        ? data.kalender
        : [];

    calendarCache[afdeling] =
      calendar;
  }

  const today = new Date();

  today.setHours(
    12,
    0,
    0,
    0
  );

  /*
   * JavaScript: zondag = 0, maandag = 1.
   * Hiermee bepalen we de maandag van de huidige week.
   */
  const dayOfWeek =
    today.getDay();

  const daysSinceMonday =
    dayOfWeek === 0
      ? 6
      : dayOfWeek - 1;

  const monday =
    new Date(today);

  monday.setDate(
    today.getDate() - daysSinceMonday
  );

  monday.setHours(
    0,
    0,
    0,
    0
  );

  const sunday =
    new Date(monday);

  sunday.setDate(
    monday.getDate() + 6
  );

  sunday.setHours(
    23,
    59,
    59,
    999
  );

  const matchesThisWeek =
    calendar.filter(match => {
      if (!match.datum) {
        return false;
      }

      const date =
        new Date(
          `${match.datum}T12:00:00`
        );

      return (
        !Number.isNaN(date.getTime()) &&
        date >= monday &&
        date <= sunday
      );
    });

  const weeksThisWeek =
    matchesThisWeek
      .map(match => Number(match.speelweek))
      .filter(Number.isFinite);

  if (weeksThisWeek.length) {
    return Math.max(...weeksThisWeek);
  }

  /*
   * Geen wedstrijd in de huidige kalenderweek:
   * val terug op de meest recente speelweek waarvan de
   * wedstrijddatum vóór vandaag ligt.
   */
  const previousWeeks =
    calendar
      .filter(match => {
        if (!match.datum) {
          return false;
        }

        const date =
          new Date(
            `${match.datum}T12:00:00`
          );

        return (
          !Number.isNaN(date.getTime()) &&
          date < monday
        );
      })
      .map(match => Number(match.speelweek))
      .filter(Number.isFinite);

  if (previousWeeks.length) {
    return Math.max(...previousWeeks);
  }

  return 1;
}

async function loadMatchday(requestedWeek = null) {
  if (!matchdayDivision) {
    matchdayDivision = currentPlayer.afdeling;
  }
  renderMatchdayDivision();
  const container =
    document.getElementById('matchdayContent');
  const title =
    document.getElementById('matchdayWeekTitle');
  const previousButton =
    document.getElementById('matchdayPreviousWeek');
  const nextButton =
    document.getElementById('matchdayNextWeek');

  if (!container || !title) {
    return;
  }

  container.innerHTML = `
    <div class="empty-state">
      <strong>Speeldag laden...</strong>
    </div>
  `;

  try {
    if (!Number.isFinite(matchdayLatestWeek)) {
      matchdayLatestWeek =
        await findLatestPlayedMatchdayWeek(matchdayDivision);
    }

    if (requestedWeek === null) {
      matchdayWeek = matchdayLatestWeek;
    } else {
      matchdayWeek = Math.max(
        1,
        Math.min(Number(requestedWeek) || 1, matchdayLatestWeek || 30)
      );
    }

    title.textContent = `Speelweek ${matchdayWeek}`;

    if (previousButton) {
      previousButton.disabled = matchdayWeek <= 1;
    }

    if (nextButton) {
      nextButton.disabled =
        matchdayWeek >= (matchdayLatestWeek || matchdayWeek);
    }

    const response = await fetch(
      `${API_URL}/?type=uitslagen` +
      `&afdeling=${encodeURIComponent(matchdayDivision)}` +
      `&speelweek=${encodeURIComponent(matchdayWeek)}`
    );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data = await response.json();
    const matches = Array.isArray(data.uitslagen)
      ? data.uitslagen
      : [];

    renderMatchday(matches);
  } catch (error) {
    console.error(error);

    container.innerHTML = `
      <div class="empty-state">
        <strong>Speeldag kon niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}

function renderMatchday(matches) {
  const container = document.getElementById('matchdayContent');
  if (!container) return;
  container.innerHTML = '';

  if (!matches.length) {
    container.innerHTML = '<div class="empty-state"><strong>Geen uitslagen gevonden</strong><p>Voor deze speelweek zijn nog geen wedstrijden ingevuld.</p></div>';
    return;
  }

  matches.forEach(match => {
    const card = document.createElement('article');
    card.className = 'matchday-match matchday-readable-card';

    if (matchdayDivision === currentPlayer.afdeling &&
        (normalize(match.thuisploeg) === normalize(currentPlayer.team) ||
         normalize(match.uitploeg) === normalize(currentPlayer.team))) {
      card.classList.add('my-match');
    }

    const partijen = Array.isArray(match.partijen) ? match.partijen : [];
    const partijenHtml = partijen.length
      ? partijen.map(renderReadablePlayerPair).join('')
      : '<div class="matchday-no-parties">Nog geen individuele partijen ingevuld.</div>';

    card.innerHTML = `
      <div class="matchday-readable-header">
        <strong class="matchday-readable-team home">${esc(match.thuisploeg || 'Thuisploeg')}</strong>
        <div class="matchday-readable-score"><span>${esc(match.thuisPunten ?? '–')}</span><small>–</small><span>${esc(match.uitPunten ?? '–')}</span></div>
        <strong class="matchday-readable-team away">${esc(match.uitploeg || 'Uitploeg')}</strong>
      </div>
      <div class="matchday-readable-body">
        ${partijenHtml}
      </div>
      ${match.ontmoetingId ? '<button class="matchday-detail-link" type="button">Bekijk wedstrijddetails ›</button>' : ''}
    `;

    const button = card.querySelector('.matchday-detail-link');
    if (button && match.ontmoetingId) {
      button.addEventListener('click', () => openMatchDetail(
        matchdayDivision, matchdayWeek, match.ontmoetingId, 'matchday'
      ));
    }
    container.appendChild(card);
  });
}

function renderReadablePlayerPair(partij) {
  const thuis = partij?.thuis || {};
  const uit = partij?.uit || {};
  const number = value => {
    if (value === null || value === undefined || value === '') return NaN;
    return Number(String(value).replace(',', '.'));
  };

  const thuisTsp = number(thuis.tsp);
  const uitTsp = number(uit.tsp);
  const thuisGsp = number(thuis.gsp);
  const uitGsp = number(uit.gsp);
  const geldig = Number.isFinite(thuisTsp) && Number.isFinite(uitTsp) &&
    thuisTsp > 0 && uitTsp > 0 && Number.isFinite(thuisGsp) && Number.isFinite(uitGsp);
  const thuisWint = geldig && thuisGsp >= thuisTsp && uitGsp < uitTsp;
  const uitWint = geldig && uitGsp >= uitTsp && thuisGsp < thuisTsp;
  const gelijk = geldig && thuisGsp >= thuisTsp && uitGsp >= uitTsp;
  const thuisClass = gelijk ? 'draw' : thuisWint ? 'win' : uitWint ? 'loss' : '';
  const uitClass = gelijk ? 'draw' : uitWint ? 'win' : thuisWint ? 'loss' : '';

  const formatStat = value => value === null || value === undefined || value === ''
    ? '–'
    : String(value);
  const formatAverage = value => Number.isFinite(number(value))
    ? formatMoyenne(value)
    : '–';

  // De cijfers blijven naast elkaar zoals in de vroegere tabel,
  // maar staan nu onder de namen. De beurten (BRT) zijn gemeenschappelijk
  // en staan centraal tussen beide spelers.
  const thuisStats = [
    { label: 'HR', value: formatStat(thuis.hr) },
    { label: 'MOY', value: formatAverage(thuis.moyenne) },
    { label: 'TSP', value: formatStat(thuis.tsp) },
    { label: 'PTN', value: formatStat(thuis.ptn) },
    { label: 'GSP', value: formatStat(thuis.gsp), resultClass: thuisClass }
  ];
  const uitStats = [
    { label: 'GSP', value: formatStat(uit.gsp), resultClass: uitClass },
    { label: 'PTN', value: formatStat(uit.ptn) },
    { label: 'TSP', value: formatStat(uit.tsp) },
    { label: 'MOY', value: formatAverage(uit.moyenne) },
    { label: 'HR', value: formatStat(uit.hr) }
  ];

  const renderSideStats = (items, side) => `
    <div class="matchday-player-stats-grid ${side}" aria-label="Statistieken ${side === 'home' ? 'thuis' : 'uit'}">
      ${items.map(item => `
        <div class="matchday-player-stat ${item.resultClass || ''}">
          <small>${item.label}</small>
          <strong>${esc(item.value)}</strong>
        </div>
      `).join('')}
    </div>
  `;

  return `
    <article class="matchday-player-pair">
      <div class="matchday-player-pair-heading">
        <strong class="matchday-player-side-name">${esc(thuis.naam || '–')}</strong>
        <strong class="matchday-player-side-name away">${esc(uit.naam || '–')}</strong>
      </div>
      <div class="matchday-player-pair-stats">
        ${renderSideStats(thuisStats, 'home')}
        <div class="matchday-brt-column" aria-label="Gemeenschappelijk aantal beurten">
          <small>BEURTEN</small>
          <strong>${esc(partij?.brt ?? '–')}</strong>
        </div>
        ${renderSideStats(uitStats, 'away')}
      </div>
    </article>
  `;
}

function formatDate(value) {
  if (!value) {
    return 'Datum onbekend';
  }

  const date =
    new Date(`${value}T12:00:00`);

  return date.toLocaleDateString(
    'nl-BE',
    {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }
  );
}


/* Verklein alleen de Speeldag-tabellen zodat alle kolommen op mobiel zichtbaar zijn. */
function pasMatchdayTabelAanSchermAan(card) {
  const container = card.querySelector('.matchday-table-scroll');
  const tabel = container?.querySelector('.matchday-compact-table');
  if (!container || !tabel) return;

  const pasAan = () => {
    const breedte = container.clientWidth;
    if (!breedte) return;

    // Transform schaalt de hele tabel, niet de afzonderlijke kolommen.
    // Werkt ook in Safari op iPhone.
    const tabelBreedte = 744;
    const schaal = Math.min(1, breedte / tabelBreedte);

    tabel.style.zoom = '';
    tabel.style.width = `${tabelBreedte}px`;
    tabel.style.minWidth = `${tabelBreedte}px`;
    tabel.style.transformOrigin = 'top left';
    tabel.style.transform = `scale(${schaal})`;

    // Transform verkleint de visuele hoogte niet in de documentflow.
    container.style.height = `${Math.ceil(tabel.offsetHeight * schaal) + 1}px`;
  };

  pasAan();
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(pasAan);
    observer.observe(container);
  } else {
    window.addEventListener('resize', pasAan, { passive: true });
  }
}

function buildSeriesButtons() {
  renderSeriesSelector();
}


function renderSeriesSelector() {
  const grid =
    document.getElementById('seriesGrid');

  selectedSeries = null;

  grid.className = 'series-grid';
  grid.innerHTML = '';

  ['A', 'B', 'C', 'D', 'E']
    .forEach(division => {
      const button =
        document.createElement('button');

      button.className =
        `series-button series-${division.toLowerCase()}`;

      button.innerHTML = `
        <strong>${division}</strong>
        <span>Afdeling ${division}</span>
      `;

      button.addEventListener(
        'click',
        () => openSeries(division)
      );

      grid.appendChild(button);
    });

  const kvaButton =
    document.createElement('button');

  kvaButton.className =
    'series-button series-kva';

  kvaButton.innerHTML = `
    <strong>KVA</strong>
    <span>Knock-out & poules</span>
  `;

  kvaButton.addEventListener(
    'click',
    openKvaSelector
  );

  grid.appendChild(kvaButton);
}



async function openKvaSelector() {
  selectedSeries = 'KVA';

  const grid =
    document.getElementById('seriesGrid');

  grid.className = 'series-detail';
  grid.innerHTML = `
    <button
      class="text-button series-back-button"
      id="kvaBackButton"
      type="button"
    >
      ← Andere reeks kiezen
    </button>

    <div class="series-detail-heading">
      <span class="eyebrow">KVA</span>
      <h3>KVA</h3>
      <p class="muted">
        Bekijk de poules en de knock-outfases van de KVA.
      </p>
    </div>

    <div class="series-detail-heading">
      <span class="eyebrow">Voorronde</span>
      <h3>Poules</h3>
      <p class="muted">
        Kies een poule om de stand en wedstrijden te bekijken.
      </p>
    </div>

    <div id="kvaPouleGrid" class="series-grid">
      <div class="empty-state">
        <strong>KVA-poules laden...</strong>
      </div>
    </div>

    <div class="series-detail-heading kva-knockout-heading">
      <span class="eyebrow">Knock-out</span>
      <h3>Volgende rondes</h3>
    </div>

    <div id="kvaFaseGrid" class="kva-phase-grid">
      <div class="empty-state">
        <strong>KVA-fases laden...</strong>
      </div>
    </div>
  `;

  document
    .getElementById('kvaBackButton')
    .addEventListener(
      'click',
      renderSeriesSelector
    );

  try {
    const response =
      await fetch(
        `${API_URL}/?type=kva`
      );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data =
      await response.json();

    const poules =
      Array.isArray(data.poules)
        ? data.poules
        : [];

    const fases =
      Array.isArray(data.fases)
        ? data.fases.filter(
            fase => fase.sleutel !== 'poules'
          )
        : [];

    renderKvaPoules(poules);
    renderKvaFases(fases);

  } catch (error) {
    console.error(error);

    const faseContainer =
      document.getElementById('kvaFaseGrid');

    const pouleContainer =
      document.getElementById('kvaPouleGrid');

    if (faseContainer) {
      faseContainer.innerHTML = `
        <div class="empty-state">
          <strong>KVA-fases konden niet geladen worden</strong>
          <p>Probeer het later opnieuw.</p>
        </div>
      `;
    }

    if (pouleContainer) {
      pouleContainer.innerHTML = `
        <div class="empty-state">
          <strong>KVA-poules konden niet geladen worden</strong>
          <p>Probeer het later opnieuw.</p>
        </div>
      `;
    }
  }
}


function renderKvaFases(fases) {
  const container =
    document.getElementById('kvaFaseGrid');

  if (!container) {
    return;
  }

  container.innerHTML = '';

  if (!fases.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen KVA-fases gevonden</strong>
      </div>
    `;
    return;
  }

  fases.forEach(fase => {
    const button =
      document.createElement('button');

    button.className =
      'kva-phase-button';

    button.innerHTML = `
      <strong>${esc(fase.naam)}</strong>
    `;

    button.addEventListener(
      'click',
      () => openKvaFase(fase.sleutel, fase.naam)
    );

    container.appendChild(button);
  });
}


async function openKvaFase(faseSleutel, faseNaam) {
  selectedSeries = 'KVA';

  const grid =
    document.getElementById('seriesGrid');

  grid.className = 'series-detail';
  grid.innerHTML = `
    <button
      class="text-button series-back-button"
      id="kvaFaseBackButton"
      type="button"
    >
      ← KVA
    </button>

    <div class="series-detail-heading">
      <span class="eyebrow">KVA</span>
      <h3>${esc(faseNaam)}</h3>
      <p class="muted">
        Wedstrijden van deze KVA-fase.
      </p>
    </div>

    <div id="kvaFaseContent">
      <div class="empty-state">
        <strong>${esc(faseNaam)} laden...</strong>
      </div>
    </div>
  `;

  document
    .getElementById('kvaFaseBackButton')
    .addEventListener(
      'click',
      openKvaSelector
    );

  try {
    const response =
      await fetch(
        `${API_URL}/?type=kva` +
        `&fase=${encodeURIComponent(faseSleutel)}`
      );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data =
      await response.json();

    renderKvaFaseWedstrijden(
      data.fase || {
        sleutel: faseSleutel,
        naam: faseNaam,
        wedstrijden: []
      }
    );

  } catch (error) {
    console.error(error);

    const container =
      document.getElementById('kvaFaseContent');

    if (container) {
      container.innerHTML = `
        <div class="empty-state">
          <strong>${esc(faseNaam)} kon niet geladen worden</strong>
          <p>Probeer het later opnieuw.</p>
        </div>
      `;
    }
  }
}


function renderKvaFaseWedstrijden(fase) {
  const container =
    document.getElementById('kvaFaseContent');

  if (!container) {
    return;
  }

  const matches =
    Array.isArray(fase.wedstrijden)
      ? [...fase.wedstrijden]
      : [];

  container.innerHTML = '';

  if (!matches.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Nog geen wedstrijden ingevuld</strong>
        <p>
          Zodra ADL2000 de ${esc(fase.naam || 'KVA-fase')} invult,
          verschijnen de wedstrijden hier automatisch.
        </p>
      </div>
    `;
    return;
  }

  matches.sort(
    (a, b) =>
      kvaDatumNaarAppSorteerWaarde(a.datum) -
      kvaDatumNaarAppSorteerWaarde(b.datum)
  );

  matches.forEach(match => {
    const card =
      document.createElement('article');

    card.className =
      'calendar-match calendar-match-kva';

    if (
      kvaTeamNaamKomtOvereen(
        match.thuisploeg,
        currentPlayer.team
      ) ||
      kvaTeamNaamKomtOvereen(
        match.uitploeg,
        currentPlayer.team
      )
    ) {
      card.classList.add('my-match');
    }

    const thuis =
      Number(
        String(match.thuisPunten ?? '')
          .replace(',', '.')
      );

    const uit =
      Number(
        String(match.uitPunten ?? '')
          .replace(',', '.')
      );

    const heeftUitslag =
      (Number.isFinite(thuis) && thuis !== 0) ||
      (Number.isFinite(uit) && uit !== 0) ||
      (
        Array.isArray(match.partijen) &&
        match.partijen.length > 0
      );

    card.innerHTML = `
      <div class="calendar-date">
        ${formatKvaDate(match.datum)}
        <span class="calendar-kva-badge">KVA</span>
      </div>

      <div class="calendar-teams">
        <span>${esc(match.thuisploeg)}</span>

        <strong>
          ${
            heeftUitslag
              ? `${esc(match.thuisPunten)} – ${esc(match.uitPunten)}`
              : 'vs'
          }
        </strong>

        <span>${esc(match.uitploeg)}</span>
      </div>

      ${
        match.lokaal
          ? `
              <div class="calendar-meta">
                ${esc(match.lokaal)}
              </div>
            `
          : ''
      }
      ${heeftUitslag ? '<button class="kva-result-detail-button" type="button">Bekijk resultaat en details ›</button>' : ''}
    `;

    const detailButton = card.querySelector('.kva-result-detail-button');
    if (detailButton) {
      detailButton.addEventListener('click', () => {
        renderKvaMatchDetails(match, container, () => renderKvaFaseWedstrijden(fase));
      });
    }
    container.appendChild(card);
  });
}


function renderKvaMatchDetails(match, container, backAction) {
  const partijen = Array.isArray(match.partijen) ? match.partijen : [];
  container.innerHTML = `
    <div class="kva-match-detail-screen">
      <button class="text-button kva-match-detail-back" type="button">← Terug naar wedstrijden</button>
      <div class="kva-match-detail-score-card">
        <span class="eyebrow">KVA · WEDSTRIJDRESULTAAT</span>
        <div class="kva-match-detail-date">${formatKvaDate(match.datum)}</div>
        <div class="kva-match-detail-teams">
          <strong>${esc(match.thuisploeg || 'Thuisploeg')}</strong>
          <div class="kva-match-detail-score"><span>${esc(match.thuisPunten ?? '–')}</span><small>–</small><span>${esc(match.uitPunten ?? '–')}</span></div>
          <strong>${esc(match.uitploeg || 'Uitploeg')}</strong>
        </div>
        ${match.lokaal ? `<p class="muted">${esc(match.lokaal)}${match.gemeente ? ` · ${esc(match.gemeente)}` : ''}</p>` : ''}
      </div>
      <h3 class="kva-match-detail-heading">Individuele partijen</h3>
      ${partijen.length ? partijen.map(renderReadablePlayerPair).join('') : '<div class="empty-state"><strong>Geen individuele details beschikbaar</strong><p>ADL2000 heeft voor deze wedstrijd nog geen individuele partijgegevens gepubliceerd.</p></div>'}
    </div>
  `;
  container.querySelector('.kva-match-detail-back')?.addEventListener('click', backAction);
  container.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function kvaDatumNaarAppSorteerWaarde(value) {
  const text =
    String(value ?? '').trim();

  if (!text) {
    return Number.MAX_SAFE_INTEGER;
  }

  const kva =
    text.match(
      /^(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?$/
    );

  if (kva) {
    const day = Number(kva[1]);
    const month = Number(kva[2]);

    let year =
      kva[3]
        ? Number(kva[3])
        : (month >= 7 ? 2026 : 2027);

    if (year < 100) {
      year += 2000;
    }

    return new Date(
      year,
      month - 1,
      day,
      12,
      0,
      0
    ).getTime();
  }

  const date =
    new Date(`${text}T12:00:00`);

  return Number.isNaN(date.getTime())
    ? Number.MAX_SAFE_INTEGER
    : date.getTime();
}


async function renderKvaPoules(poules) {
  const container =
    document.getElementById('kvaPouleGrid');

  if (!container) {
    return;
  }

  container.innerHTML = '';

  if (!poules.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen KVA-poules gevonden</strong>
      </div>
    `;
    return;
  }

  let eigenPoule = null;

  try {
    if (currentPlayer?.team) {
      const response = await fetch(
        `${API_URL}/?type=kva` +
        `&team=${encodeURIComponent(currentPlayer.team)}`
      );

      if (response.ok) {
        const data =
          await response.json();

        if (
          data.gevonden &&
          data.koppeling
        ) {
          eigenPoule =
            Number(data.koppeling.poule);
        }
      }
    }
  } catch (error) {
    console.error(
      'Eigen KVA-poule kon niet bepaald worden:',
      error
    );
  }

  poules.forEach(poule => {
    const button =
      document.createElement('button');

    button.className =
      'series-button series-kva';

    if (
      eigenPoule !== null &&
      Number(poule.nummer) === eigenPoule
    ) {
      button.classList.add(
        'series-kva-own'
      );
    }

    button.innerHTML = `
      <strong>${esc(poule.nummer)}</strong>
      <span>${esc(poule.naam)}</span>
    `;

    button.addEventListener(
      'click',
      () => openKvaPoule(poule.nummer)
    );

    container.appendChild(button);
  });
}

async function openKvaPoule(pouleNummer) {
  selectedSeries = 'KVA';

  const grid =
    document.getElementById('seriesGrid');

  grid.className = 'series-detail';
  grid.innerHTML = `
    <button
      class="text-button series-back-button"
      id="kvaPouleBackButton"
      type="button"
    >
      ← KVA-poules
    </button>

    <div class="series-detail-heading">
      <span class="eyebrow">KVA</span>
      <h3>Poule ${esc(pouleNummer)}</h3>
      <p class="muted">
        Bekijk de stand of kalender van deze KVA-poule.
      </p>
    </div>

    <div class="series-actions">
      <button
        class="primary-button"
        id="kvaStandButton"
        type="button"
      >
        Stand
      </button>

      <button
        class="secondary-button"
        id="kvaCalendarButton"
        type="button"
      >
        Kalender & uitslagen
      </button>
    </div>

    <div id="kvaContent">
      <div class="empty-state">
        <strong>KVA-poule laden...</strong>
      </div>
    </div>
  `;

  document
    .getElementById('kvaPouleBackButton')
    .addEventListener(
      'click',
      openKvaSelector
    );

  try {
    const response =
      await fetch(
        `${API_URL}/?type=kva` +
        `&poule=${encodeURIComponent(pouleNummer)}`
      );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data =
      await response.json();

    const poule =
      data.poule || null;

    if (!poule) {
      throw new Error('KVA-poule niet gevonden');
    }

    const standButton =
      document.getElementById('kvaStandButton');

    const calendarButton =
      document.getElementById('kvaCalendarButton');

    standButton.addEventListener(
      'click',
      () => {
        standButton.className = 'primary-button';
        calendarButton.className = 'secondary-button';
        renderKvaStand(poule);
      }
    );

    calendarButton.addEventListener(
      'click',
      () => {
        standButton.className = 'secondary-button';
        calendarButton.className = 'primary-button';
        renderKvaCalendar(poule);
      }
    );

    renderKvaStand(poule);

  } catch (error) {
    console.error(error);

    const container =
      document.getElementById('kvaContent');

    if (container) {
      container.innerHTML = `
        <div class="empty-state">
          <strong>KVA-poule kon niet geladen worden</strong>
          <p>Probeer het later opnieuw.</p>
        </div>
      `;
    }
  }
}


function renderKvaStand(poule) {
  const container =
    document.getElementById('kvaContent');

  if (!container) {
    return;
  }

  const rows =
    Array.isArray(poule.stand)
      ? poule.stand
      : [];

  if (!rows.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen stand gevonden</strong>
      </div>
    `;
    return;
  }

  const table =
    document.createElement('div');

  table.className =
    'stand-table stand-table-full';

  table.innerHTML = `
    <div class="stand-row stand-header">
      <span>#</span>
      <span>Ploeg</span>
      <span>GSP</span>
      <span>W</span>
      <span>V</span>
      <span>G</span>
      <span>Punten</span>
    </div>
  `;

  rows.forEach(row => {
    const element =
      document.createElement('div');

    element.className =
      'stand-row';

    if (
      normalize(row.ploeg) ===
      normalize(currentPlayer.team)
    ) {
      element.classList.add('my-team');
    }

    element.innerHTML = `
      <span class="stand-position">
        ${esc(row.positie)}
      </span>

      <span class="stand-team">
        ${esc(row.ploeg)}
      </span>

      <span class="stand-gsp">
        ${esc(row.gsp)}
      </span>

      <span>${esc(row.winst ?? '–')}</span>
      <span>${esc(row.verlies ?? '–')}</span>
      <span>${esc(row.gelijk ?? '–')}</span>

      <span class="stand-points">
        ${esc(row.punten)}
      </span>
    `;

    table.appendChild(element);
  });

  container.innerHTML = '';
  container.appendChild(table);
}


function renderKvaCalendar(poule) {
  const container =
    document.getElementById('kvaContent');

  if (!container) {
    return;
  }

  const matches =
    Array.isArray(poule.wedstrijden)
      ? [...poule.wedstrijden]
      : [];

  matches.sort((a, b) => {
    const weekDifference =
      (Number(a.speelweek) || 0) -
      (Number(b.speelweek) || 0);

    if (weekDifference !== 0) {
      return weekDifference;
    }

    return String(a.datum || '')
      .localeCompare(
        String(b.datum || '')
      );
  });

  container.innerHTML = '';

  if (!matches.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen wedstrijden gevonden</strong>
      </div>
    `;
    return;
  }

  let lastWeek = null;

  matches.forEach(match => {
    if (match.speelweek !== lastWeek) {
      const heading =
        document.createElement('div');

      heading.className =
        'week-heading';

      heading.textContent =
        `Speelweek ${match.speelweek}`;

      container.appendChild(heading);

      lastWeek =
        match.speelweek;
    }

    const card =
      document.createElement('article');

    card.className =
      'calendar-match';

    if (
      kvaTeamNaamKomtOvereen(
        match.thuisploeg,
        currentPlayer.team
      ) ||
      kvaTeamNaamKomtOvereen(
        match.uitploeg,
        currentPlayer.team
      )
    ) {
      card.classList.add('my-match');
    }

    const kvaScoreGetal = value => {
      const getal =
        Number(
          String(value ?? '')
            .replace(',', '.')
        );

      return Number.isFinite(getal)
        ? getal
        : 0;
    };

    const heeftUitslag =
      kvaScoreGetal(match.thuisPunten) !== 0 ||
      kvaScoreGetal(match.uitPunten) !== 0 ||
      (
        Array.isArray(match.partijen) &&
        match.partijen.length > 0
      );

    card.innerHTML = `
      <div class="calendar-date">
        ${formatKvaDate(match.datum)}
      </div>

      <div class="calendar-teams">
        <span>${esc(match.thuisploeg)}</span>

        <strong>
          ${
            heeftUitslag
              ? `${esc(match.thuisPunten)} – ${esc(match.uitPunten)}`
              : 'vs'
          }
        </strong>

        <span>${esc(match.uitploeg)}</span>
      </div>

      ${
        match.lokaal
          ? `
              <div class="calendar-meta">
                ${esc(match.lokaal)}
              </div>
            `
          : ''
      }
      ${heeftUitslag ? '<button class="kva-result-detail-button" type="button">Bekijk resultaat en details ›</button>' : ''}
    `;

    const detailButton = card.querySelector('.kva-result-detail-button');
    if (detailButton) {
      detailButton.addEventListener('click', () => {
        renderKvaMatchDetails(match, container, () => renderKvaCalendar(poule));
      });
    }
    container.appendChild(card);
  });
}


function kvaTeamNaamKomtOvereen(a, b) {
  const kort = value =>
    normalize(value)
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(
        /^(bc|kc|kb|kbc|bb|pc)\s+/,
        ''
      )
      .trim();

  return kort(a) === kort(b);
}


function formatKvaDate(value) {
  if (!value) {
    return 'Datum onbekend';
  }

  const text =
    String(value).trim();

  const match =
    text.match(/^(\d{1,2})\/(\d{1,2})$/);

  if (!match) {
    return formatDate(text);
  }

  const day =
    Number(match[1]);

  const month =
    Number(match[2]);

  const currentYear =
    new Date().getFullYear();

  const year =
    month >= 7
      ? currentYear
      : currentYear + 1;

  const date =
    new Date(
      year,
      month - 1,
      day,
      12,
      0,
      0
    );

  return date.toLocaleDateString(
    'nl-BE',
    {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }
  );
}


function openSeries(division) {
  selectedSeries = division;
  seriesStandMode = 'ploegen';

  const grid =
    document.getElementById('seriesGrid');

  grid.className = 'series-detail';
  grid.innerHTML = `
    <button
      class="text-button series-back-button"
      id="seriesBackButton"
      type="button"
    >
      ← Andere afdeling kiezen
    </button>

    <div class="series-detail-heading">
      <span class="eyebrow">Competitie</span>
      <h3>Afdeling ${esc(division)}</h3>
      <p class="muted">
        Bekijk de volledige stand of kalender van deze afdeling.
      </p>
    </div>

    <div class="series-actions">
      <button
        class="secondary-button"
        id="seriesStandButton"
        type="button"
      >
        Stand
      </button>

      <button
        class="secondary-button"
        id="seriesCalendarButton"
        type="button"
      >
        Kalender & uitslagen
      </button>
    </div>

    <div id="seriesContent"></div>
  `;

  document
    .getElementById('seriesBackButton')
    .addEventListener('click', renderSeriesSelector);

  const standButton = document.getElementById('seriesStandButton');
  const calendarButton = document.getElementById('seriesCalendarButton');

  standButton.addEventListener('click', () => {
    standButton.className = 'primary-button';
    calendarButton.className = 'secondary-button';
    loadSeriesStand(division);
  });

  calendarButton.addEventListener('click', () => {
    standButton.className = 'secondary-button';
    calendarButton.className = 'primary-button';
    loadSeriesCalendar(division);
  });
}


async function getSeriesCalendar(division) {
  let calendar = calendarCache[division];

  if (calendar) {
    return calendar;
  }

  const response = await fetch(
    `${API_URL}/?type=kalender` +
    `&afdeling=${encodeURIComponent(division)}`
  );

  if (!response.ok) {
    throw new Error(response.status);
  }

  const data = await response.json();

  calendar = data.kalender || [];
  calendarCache[division] = calendar;

  return calendar;
}


async function getCurrentSeriesWeek(division) {
  const calendar = await getSeriesCalendar(division);
  const now = new Date();

  const pastMatches = calendar.filter(match => {
    if (!match.datum) {
      return false;
    }

    return new Date(`${match.datum}T23:59:59`) <= now;
  });

  if (!pastMatches.length) {
    return 1;
  }

  return Math.max(
    ...pastMatches.map(
      match => Number(match.speelweek) || 1
    )
  );
}


async function loadSeriesStand(division, mode = seriesStandMode) {
  const container =
    document.getElementById('seriesContent');

  if (!container) {
    return;
  }

  seriesStandMode = mode;

  container.innerHTML = `
    <div class="series-stand-mode" id="seriesStandModeControls">
      <button
        class="${seriesStandMode === 'ploegen' ? 'primary-button' : 'secondary-button'}"
        data-series-stand-mode="ploegen"
        type="button"
      >
        Ploegen
      </button>

      <button
        class="${seriesStandMode === 'individueel' ? 'primary-button' : 'secondary-button'}"
        data-series-stand-mode="individueel"
        type="button"
      >
        Individueel
      </button>
    </div>

    <div class="empty-state">
      <strong>${seriesStandMode === 'individueel' ? 'Individuele stand' : 'Stand'} laden...</strong>
    </div>
  `;

  container
    .querySelectorAll('[data-series-stand-mode]')
    .forEach(button => {
      button.addEventListener('click', () => {
        loadSeriesStand(
          division,
          button.dataset.seriesStandMode
        );
      });
    });

  try {
    const week =
      await getCurrentSeriesWeek(division);

    const type =
      seriesStandMode === 'individueel'
        ? 'individueel'
        : 'stand';

    const response = await fetch(
      `${API_URL}/?type=${type}` +
      `&afdeling=${encodeURIComponent(division)}` +
      `&speelweek=${encodeURIComponent(week)}`
    );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data = await response.json();
    const rows = data.stand || [];

    const controls =
      container.querySelector('#seriesStandModeControls');

    const content = document.createElement('div');
    content.className = 'series-stand-content';

    if (seriesStandMode === 'individueel') {
      renderSeriesIndividualStand(content, rows);
    } else {
      renderSeriesStand(content, rows);
    }

    container.innerHTML = '';
    container.appendChild(controls);
    container.appendChild(content);

  } catch (error) {
    console.error(error);

    const loading =
      container.querySelector('.empty-state');

    if (loading) {
      loading.innerHTML = `
        <strong>Stand kon niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      `;
    }
  }
}


function renderSeriesStand(container, rows) {
  if (!rows.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen stand gevonden</strong>
      </div>
    `;
    return;
  }

  const table = document.createElement('div');
  table.className = 'stand-table stand-table-full';

  table.innerHTML = `
    <div class="stand-row stand-header">
      <span>#</span>
      <span>Ploeg</span>
      <span>GSP</span>
      <span>W</span>
      <span>V</span>
      <span>G</span>
      <span>Punten</span>
    </div>
  `;

  rows.forEach(row => {
    const element = document.createElement('div');
    element.className = 'stand-row';

    if (
      normalize(row.ploeg) ===
      normalize(currentPlayer.team)
    ) {
      element.classList.add('my-team');
    }

    const won = row.gewonnen ?? row.winst ?? row.w ?? '–';
    const lost = row.verloren ?? row.verlies ?? row.v ?? '–';
    const drawn = row.gelijk ?? row.g ?? '–';

    element.innerHTML = `
      <span class="stand-position">${esc(row.positie)}</span>
      <span class="stand-team">${esc(row.ploeg)}</span>
      <span class="stand-gsp">${esc(row.gsp)}</span>
      <span>${esc(won)}</span>
      <span>${esc(lost)}</span>
      <span>${esc(drawn)}</span>
      <span class="stand-points">${esc(row.punten)}</span>
    `;

    table.appendChild(element);
  });

  container.innerHTML = '';
  container.appendChild(table);
}


function renderSeriesIndividualStand(container, rows) {
  if (!rows.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen individuele stand gevonden</strong>
      </div>
    `;
    return;
  }

  const table = document.createElement('div');
  table.className = 'individual-stand-table';

  table.innerHTML = `
    <div class="individual-stand-row individual-stand-header">
      <span>#</span>
      <span>Speler</span>
      <span>Ploeg</span>
      <span>TSP</span>
      <span>PTN</span>
      <span>BNS</span>
      <span>Totaal</span>
    </div>
  `;

  rows.forEach(row => {
    const element = document.createElement('div');
    element.className = 'individual-stand-row';

    if (
      String(row.spelerId) ===
      String(currentPlayer.id)
    ) {
      element.classList.add('my-team');
    }

    element.innerHTML = `
      <span>${esc(row.positie)}</span>
      <span><strong>${esc(row.naam)}</strong></span>
      <span>${esc(row.ploeg)}</span>
      <span>${esc(row.tsp)}</span>
      <span>${formatStandNumber(row.ptn)}</span>
      <span>${formatStandNumber(row.bonus)}</span>
      <span><strong>${formatStandNumber(row.totaal)}</strong></span>
    `;

    table.appendChild(element);
  });

  container.innerHTML = '';
  container.appendChild(table);
}

async function loadSeriesCalendar(division) {
  const container =
    document.getElementById('seriesContent');

  if (!container) {
    return;
  }

  container.innerHTML = `
    <div class="empty-state">
      <strong>Kalender laden...</strong>
    </div>
  `;

  try {
    const calendar =
      [...await getSeriesCalendar(division)]
        .sort(
          (a, b) =>
            String(a.datum).localeCompare(
              String(b.datum)
            )
        );

    const weeks =
      [...new Set(
        calendar.map(match => match.speelweek)
      )];

    const results = {};

    const finishedWeeks =
      weeks.filter(week => {
        const matches =
          calendar.filter(
            item => item.speelweek === week
          );

        return matches.some(match =>
          match.datum &&
          new Date(`${match.datum}T23:59:59`) <= new Date()
        );
      });

    await Promise.all(
      finishedWeeks.map(async week => {
        try {
          const response = await fetch(
            `${API_URL}/?type=uitslagen` +
            `&afdeling=${encodeURIComponent(division)}` +
            `&speelweek=${encodeURIComponent(week)}`
          );

          if (!response.ok) {
            return;
          }

          const data = await response.json();

          (data.uitslagen || []).forEach(result => {
            results[String(result.ontmoetingId)] = result;
          });
        } catch {
          // Ontbrekende uitslag blokkeert de kalender niet.
        }
      })
    );

    renderSeriesCalendar(
      container,
      calendar,
      results
    );

  } catch (error) {
    console.error(error);

    container.innerHTML = `
      <div class="empty-state">
        <strong>Kalender kon niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}


function renderSeriesCalendar(
  container,
  calendar,
  results
) {
  container.innerHTML = '';

  if (!calendar.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen wedstrijden gevonden</strong>
      </div>
    `;
    return;
  }

  let lastWeek = null;

  calendar.forEach(match => {
    if (match.speelweek !== lastWeek) {
      const heading =
        document.createElement('div');

      heading.className = 'week-heading';
      heading.textContent =
        `Speelweek ${match.speelweek}`;

      container.appendChild(heading);
      lastWeek = match.speelweek;
    }

    const result =
      results[String(match.ontmoetingId)];

    const card =
      document.createElement('article');

    card.className = 'calendar-match';

    if (
      normalize(match.thuisploeg) ===
        normalize(currentPlayer.team) ||
      normalize(match.uitploeg) ===
        normalize(currentPlayer.team)
    ) {
      card.classList.add('my-match');
    }

    card.innerHTML = `
      <div class="calendar-date">
        ${formatDate(match.datum)}
      </div>

      <div class="calendar-teams">
        <span>${esc(match.thuisploeg)}</span>

        ${
          result
            ? `
              <strong>
                ${esc(result.thuisPunten)}
                –
                ${esc(result.uitPunten)}
              </strong>
            `
            : '<strong>–</strong>'
        }

        <span>${esc(match.uitploeg)}</span>
      </div>

      ${
        match.lokaal
          ? `<div class="calendar-meta">${esc(match.lokaal)}</div>`
          : ''
      }
    `;

    if (result?.ontmoetingId) {
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      const openDetail = () =>
        openMatchDetail(
          division,
          match.speelweek,
          result.ontmoetingId,
          'series'
        );

      card.addEventListener('click', openDetail);
      card.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openDetail();
        }
      });
    }

    container.appendChild(card);
  });
}

function bindMatchDetail() {
  const backButton =
    document.getElementById('matchDetailBackButton');

  if (!backButton) {
    return;
  }

  backButton.addEventListener('click', () => {
    if (matchDetailReturn === 'calendar') {
      showMainScreen('calendar');
      return;
    }

    if (matchDetailReturn === 'matchday') {
      showMainScreen('matchday');
      return;
    }

    if (matchDetailReturn === 'series') {
      const returnSeries = selectedSeries;

      showMainScreen('series').then(() => {
        if (returnSeries) {
          openSeries(returnSeries);
          loadSeriesCalendar(returnSeries);
        }
      });
      return;
    }

    showMainScreen('home');
  });
}


async function openMatchDetail(
  afdeling,
  speelweek,
  ontmoetingId,
  returnTo = 'home'
) {
  if (!ontmoetingId) {
    return;
  }

  matchDetailReturn = returnTo;
  showOnly('matchDetail');

  const description =
    document.getElementById('matchDetailDescription');
  const container =
    document.getElementById('matchDetailContent');

  description.textContent =
    `Afdeling ${afdeling} · Speelweek ${speelweek}`;

  container.innerHTML = `
    <div class="empty-state">
      <strong>Wedstrijd laden...</strong>
    </div>
  `;

  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });

  try {
    const response = await fetch(
      `${API_URL}/?type=uitslagen` +
      `&afdeling=${encodeURIComponent(afdeling)}` +
      `&speelweek=${encodeURIComponent(speelweek)}`
    );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data = await response.json();
    const match = (data.uitslagen || []).find(
      item =>
        String(item.ontmoetingId) ===
        String(ontmoetingId)
    );

    if (!match) {
      throw new Error('Ontmoeting niet gevonden');
    }

    renderMatchDetail(container, match);

  } catch (error) {
    console.error(error);

    container.innerHTML = `
      <div class="empty-state">
        <strong>Wedstrijd kon niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}


function renderMatchDetail(container, match) {
  const partijen =
    Array.isArray(match.partijen)
      ? match.partijen
      : [];

  container.innerHTML = `
    <article class="match-detail-hero match-detail-hero-compact">
      <div class="match-detail-team match-detail-team-home">
        ${esc(match.thuisploeg)}
      </div>

      <div class="match-detail-score">
        ${esc(match.thuisPunten ?? '–')}
        <span>–</span>
        ${esc(match.uitPunten ?? '–')}
      </div>

      <div class="match-detail-team match-detail-team-away">
        ${esc(match.uitploeg)}
      </div>
    </article>

    <div class="match-detail-table-heading">
      <span>Partijen</span>
      <strong>${partijen.length}</strong>
    </div>

    <div id="matchDetailGames" class="match-detail-games match-detail-games-compact"></div>
  `;

  const gamesContainer =
    document.getElementById('matchDetailGames');

  if (!partijen.length) {
    gamesContainer.innerHTML = `
      <div class="empty-state">
        <strong>Geen individuele partijen gevonden</strong>
      </div>
    `;
    return;
  }

  partijen.forEach((partij, index) => {
    const thuis = partij.thuis || {};
    const uit = partij.uit || {};
    const brt = partij.brt ?? '–';

    const card = document.createElement('article');
    card.className = 'match-detail-party';

    card.innerHTML = `
      <div class="match-detail-party-title">
        <span>Partij ${index + 1}</span>
        <span class="match-detail-party-brt">
          BRT <strong>${esc(brt)}</strong>
        </span>
      </div>

      <div class="match-detail-party-player match-detail-party-player-home">
        <div class="match-detail-party-name">
          <small>Thuis</small>
          <strong>${esc(thuis.naam || '–')}</strong>
        </div>

        ${renderMatchDetailStats(thuis)}
      </div>

      <div class="match-detail-party-player match-detail-party-player-away">
        <div class="match-detail-party-name">
          <small>Uit</small>
          <strong>${esc(uit.naam || '–')}</strong>
        </div>

        ${renderMatchDetailStats(uit)}
      </div>
    `;

    gamesContainer.appendChild(card);
  });
}


function renderMatchDetailStats(player) {
  return `
    <div class="match-detail-party-stats">
      <span><small>TSP</small><b>${esc(player?.tsp ?? '–')}</b></span>
      <span><small>GSP</small><b>${esc(player?.gsp ?? '–')}</b></span>
      <span><small>MOY</small><b>${formatMoyenne(player?.moyenne)}</b></span>
      <span><small>HR</small><b>${esc(player?.hr ?? '–')}</b></span>
      <span class="match-detail-party-ptn"><small>PTN</small><b>${formatStandNumber(player?.ptn)}</b></span>
    </div>
  `;
}

function openRecords() {
  showOnly('records');

  document.querySelectorAll('.nav-item').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.nav === 'more'
    );
  });

  renderRecordsSelector();

  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
}


function renderRecordsSelector() {
  const container =
    document.getElementById('recordsContent');

  container.innerHTML = `
    <div class="records-type-tabs">
      <button
        class="records-tab ${selectedRecordType === 'kortste' ? 'active' : ''}"
        id="recordsKortsteButton"
        type="button"
      >
        Kortste wedstrijd
      </button>

      <button
        class="records-tab ${selectedRecordType === 'hoogste' ? 'active' : ''}"
        id="recordsHoogsteButton"
        type="button"
      >
        Hoogste reeks
      </button>
    </div>

    <div id="recordsResults"></div>
  `;

  document
    .getElementById('recordsKortsteButton')
    .addEventListener(
      'click',
      () => {
        selectedRecordType = 'kortste';
        loadRecords('kortste');
      }
    );

  document
    .getElementById('recordsHoogsteButton')
    .addEventListener(
      'click',
      () => {
        selectedRecordType = 'hoogste';
        loadRecords('hoogste');
      }
    );

  loadRecords(selectedRecordType);
}


async function loadRecords(record) {
  selectedRecordType = record;

  document
    .querySelectorAll('.records-tab')
    .forEach(button => {
      button.classList.toggle(
        'active',
        (
          record === 'kortste' &&
          button.id === 'recordsKortsteButton'
        ) ||
        (
          record === 'hoogste' &&
          button.id === 'recordsHoogsteButton'
        )
      );
    });

  const container =
    document.getElementById('recordsResults');

  container.innerHTML = `
    <div class="empty-state">
      <strong>Records laden...</strong>
    </div>
  `;

  try {
    const response = await fetch(
      `${API_URL}/?type=records` +
      `&record=${encodeURIComponent(record)}`
    );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data = await response.json();

    renderRecords(
      container,
      record,
      data.categorieen || {}
    );

  } catch (error) {
    console.error(error);

    container.innerHTML = `
      <div class="empty-state">
        <strong>Records konden niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}


function renderRecords(
  container,
  record,
  categories
) {
  container.innerHTML = '';

  const title =
    document.createElement('div');

  title.className = 'section-heading records-result-heading';
  title.innerHTML = `
    <span class="eyebrow">Records</span>
    <h3>
      ${
        record === 'kortste'
          ? 'Kortste wedstrijd'
          : 'Hoogste reeks'
      }
    </h3>
  `;

  container.appendChild(title);

  const categoryNames =
    ['13-19', '21-28', '32-100'];

  if (!categoryNames.includes(selectedRecordCategory)) {
    selectedRecordCategory = '13-19';
  }

  const categoryTabs =
    document.createElement('div');

  categoryTabs.className =
    'records-category-tabs';

  categoryTabs.innerHTML =
    categoryNames.map(category => `
      <button
        class="records-category-tab ${selectedRecordCategory === category ? 'active' : ''}"
        data-record-category="${esc(category)}"
        type="button"
      >
        ${esc(category)}
      </button>
    `).join('');

  container.appendChild(categoryTabs);

  const categoryContent =
    document.createElement('div');

  categoryContent.className =
    'records-category-content';

  container.appendChild(categoryContent);

  const renderCategory = category => {
    selectedRecordCategory = category;

    categoryTabs
      .querySelectorAll('[data-record-category]')
      .forEach(button => {
        button.classList.toggle(
          'active',
          button.dataset.recordCategory === category
        );
      });

    categoryContent.innerHTML = '';

    const rows =
      Array.isArray(categories[category])
        ? categories[category]
        : [];

    const section =
      document.createElement('section');

    section.className =
      'dashboard-card records-category-card';

    const heading =
      document.createElement('div');

    heading.className = 'card-heading';
    heading.innerHTML = `
      <div>
        <span class="card-label">TSP-categorie</span>
        <h3>${esc(category)}</h3>
      </div>
    `;

    section.appendChild(heading);

    if (!rows.length) {
      section.insertAdjacentHTML(
        'beforeend',
        `
          <div class="empty-state compact">
            <strong>Geen records gevonden</strong>
          </div>
        `
      );

      categoryContent.appendChild(section);
      return;
    }

    const table =
      document.createElement('div');

    table.className = 'records-table';

    const header =
      document.createElement('div');

    header.className =
      'records-row records-header';

    if (record === 'kortste') {
      header.innerHTML = `
        <span>#</span>
        <span>Speler</span>
        <span>GSP</span>
        <span>BRT</span>
        <span>MOY</span>
      `;
    } else {
      header.innerHTML = `
        <span>#</span>
        <span>Speler</span>
        <span>PERC</span>
        <span>HR</span>
        <span>TSP</span>
      `;
    }

    table.appendChild(header);

    rows.forEach(row => {
      const element =
        document.createElement('div');

      element.className =
        'records-row';

      if (record === 'kortste') {
        element.innerHTML = `
          <span>${esc(row.positie)}</span>
          <span>
            <strong>${esc(row.naam)}</strong>
            <small>
              ${esc(row.datum)}
              · Afd. ${esc(row.afdeling)}
              · ${esc(row.ploeg)}
            </small>
          </span>
          <span>${esc(row.gsp)}</span>
          <span>${esc(row.brt)}</span>
          <span>${esc(row.moyenne)}</span>
        `;
      } else {
        element.innerHTML = `
          <span>${esc(row.positie)}</span>
          <span>
            <strong>${esc(row.naam)}</strong>
            <small>
              ${esc(row.datum)}
              · Afd. ${esc(row.afdeling)}
              · ${esc(row.ploeg)}
            </small>
          </span>
          <span>${esc(row.percentage)}%</span>
          <span>${esc(row.hr)}</span>
          <span>${esc(row.tsp)}</span>
        `;
      }

      table.appendChild(element);
    });

    section.appendChild(table);
    categoryContent.appendChild(section);
  };

  categoryTabs
    .querySelectorAll('[data-record-category]')
    .forEach(button => {
      button.addEventListener('click', () => {
        renderCategory(
          button.dataset.recordCategory
        );
      });
    });

  renderCategory(selectedRecordCategory);
}

function openPlayerStats(player = currentPlayer) {
  viewedPlayer = player || currentPlayer;
  playerStatsMode = 'season';
  playerStatsRenderCache = null;
  showOnly('playerStats');

  document.querySelectorAll('.nav-item').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.nav === 'more'
    );
  });

  loadPlayerStats(viewedPlayer);

  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
}


function openOtherPlayerStats(player) {
  if (!player) {
    return;
  }

  openPlayerStats(player);
}


async function loadPlayerStats(profilePlayer = currentPlayer) {
  const container =
    document.getElementById('playerStatsContent');

  if (!container || !profilePlayer) {
    return;
  }

  container.innerHTML = `
    <div class="empty-state">
      <strong>Persoonlijke statistieken laden...</strong>
    </div>
  `;

  try {
    const response = await fetch(
      `${API_URL}/?type=speler` +
      `&spelerId=${encodeURIComponent(profilePlayer.id)}`
    );

    if (!response.ok) {
      throw new Error(response.status);
    }

    const data = await response.json();

    const historyResponse = await fetch(
      `${API_URL}/?type=speler-historiek` +
      `&spelerId=${encodeURIComponent(profilePlayer.id)}`
    );

    if (!historyResponse.ok) {
      throw new Error(historyResponse.status);
    }

    const historyData = await historyResponse.json();

    renderPlayerStats(container, data, historyData, profilePlayer);

  } catch (error) {
    console.error(error);

    container.innerHTML = `
      <div class="empty-state">
        <strong>Persoonlijke statistieken konden niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}


function renderPlayerStats(container, data, historyData, profilePlayer = currentPlayer) {
  const summary = data.samenvatting || {};
  const matches =
    Array.isArray(data.wedstrijden)
      ? data.wedstrijden
      : [];

  playerStatsRenderCache = {
    container,
    data,
    historyData,
    profilePlayer
  };

  container.innerHTML = `
    <div class="player-stats-mode segmented">
      <button
        class="segment ${playerStatsMode === 'season' ? 'active' : ''}"
        data-player-stats-mode="season"
        type="button"
      >
        Huidig seizoen
      </button>

      <button
        class="segment ${playerStatsMode === 'alltime' ? 'active' : ''}"
        data-player-stats-mode="alltime"
        type="button"
      >
        All time
      </button>
    </div>

    <div id="playerStatsModeContent"></div>
  `;

  container
    .querySelectorAll('[data-player-stats-mode]')
    .forEach(button => {
      button.addEventListener('click', () => {
        const mode = button.dataset.playerStatsMode;

        if (mode === playerStatsMode) {
          return;
        }

        playerStatsMode = mode;

        if (playerStatsRenderCache) {
          renderPlayerStats(
            playerStatsRenderCache.container,
            playerStatsRenderCache.data,
            playerStatsRenderCache.historyData,
            playerStatsRenderCache.profilePlayer
          );
        }
      });
    });

  const modeContent =
    document.getElementById('playerStatsModeContent');

  if (playerStatsMode === 'alltime') {
    renderPlayerStatsAllTime(
      modeContent,
      historyData,
      profilePlayer
    );
  } else {
    renderPlayerStatsSeason(
      modeContent,
      data,
      summary,
      matches,
      profilePlayer
    );
  }
}


function renderPlayerStatsSeason(
  container,
  data,
  summary,
  matches,
  profilePlayer
) {
  container.innerHTML = `
    <article class="dashboard-card player-stats-overview-card">
      <div class="card-heading">
        <div>
          <span class="card-label">Seizoen 2026-27</span>
          <h3>${esc(data.naam || profilePlayer?.naam || '')}</h3>
        </div>
      </div>

      <div class="player-stats-summary player-stats-season-summary">
        <div>
          <span>Wedstrijden</span>
          <strong>${esc(data.aantalWedstrijden ?? matches.length)}</strong>
        </div>
        <div>
          <span>Winst</span>
          <strong>${esc(summary.gewonnen ?? 0)}</strong>
        </div>
        <div>
          <span>Gelijk</span>
          <strong>${esc(summary.gelijk ?? 0)}</strong>
        </div>
        <div>
          <span>Verlies</span>
          <strong>${esc(summary.verloren ?? 0)}</strong>
        </div>
        <div>
          <span>Gem. moyenne</span>
          <strong>${formatMoyenne(summary.gemiddeldeMoyenne)}</strong>
        </div>
        <div>
          <span>Beste moyenne</span>
          <strong>${formatMoyenne(summary.hoogsteMoyenne)}</strong>
        </div>
        <div>
          <span>Hoogste reeks</span>
          <strong>${esc(summary.hoogsteReeks ?? '–')}</strong>
        </div>
        <div>
          <span>ADL-punten</span>
          <strong>${formatStandNumber(summary.totaalPtn)}</strong>
        </div>
      </div>
    </article>

    <div class="section-heading player-stats-section-heading">
      <span class="eyebrow">Huidig seizoen</span>
      <h3>Moyenne per wedstrijd</h3>
    </div>

    <div id="playerStatsChart"></div>

    <div class="section-heading player-stats-section-heading">
      <span class="eyebrow">Wedstrijden</span>
      <h3>Gespeelde partijen</h3>
    </div>

    <div id="playerStatsMatches"></div>
  `;

  renderPlayerStatsChart(
    document.getElementById('playerStatsChart'),
    matches
  );

  renderPlayerStatsMatches(
    document.getElementById('playerStatsMatches'),
    matches
  );
}


function renderPlayerStatsAllTime(
  container,
  historyData,
  profilePlayer
) {
  container.innerHTML = `
    <article class="dashboard-card player-stats-alltime-intro">
      <span class="card-label">Carrière</span>
      <h3>${esc(profilePlayer?.naam || '')}</h3>
      <p class="muted">
        Persoonlijke records, TSP en historiek over alle beschikbare seizoenen.
      </p>
    </article>

    <div class="section-heading player-stats-section-heading">
      <span class="eyebrow">All time</span>
      <h3>Persoonlijke records</h3>
    </div>
    <div id="playerStatsRecords"></div>

    <div class="section-heading player-stats-section-heading">
      <span class="eyebrow">All time</span>
      <h3>TSP</h3>
    </div>
    <div id="playerStatsTsp"></div>

    <div class="section-heading player-stats-section-heading">
      <span class="eyebrow">All time</span>
      <h3>Historiek per seizoen</h3>
    </div>
    <div id="playerStatsHistory"></div>

    <div class="section-heading player-stats-section-heading">
      <span class="eyebrow">All time</span>
      <h3>TSP-wijzigingen</h3>
    </div>
    <div id="playerStatsTspChanges"></div>
  `;

  renderPlayerStatsRecords(
    document.getElementById('playerStatsRecords'),
    historyData?.records || {}
  );

  renderPlayerStatsTsp(
    document.getElementById('playerStatsTsp'),
    historyData?.tsp || {}
  );

  renderPlayerStatsHistory(
    document.getElementById('playerStatsHistory'),
    historyData?.seizoenen || []
  );

  renderPlayerStatsTspChanges(
    document.getElementById('playerStatsTspChanges'),
    historyData?.tspWijzigingen || []
  );
}


function renderPlayerStatsChart(container, matches) {
  if (!container) {
    return;
  }

  const points = (Array.isArray(matches) ? matches : [])
    .map(match => {
      const moyenne = Number(
        String(match.moyenne ?? '').replace(',', '.')
      );

      return {
        match,
        moyenne
      };
    })
    .filter(item => Number.isFinite(item.moyenne))
    .sort((a, b) => {
      const dateA = new Date(`${a.match.datum}T12:00:00`);
      const dateB = new Date(`${b.match.datum}T12:00:00`);
      return dateA - dateB;
    });

  if (!points.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Nog geen moyennegegevens beschikbaar</strong>
      </div>
    `;
    return;
  }

  const width = 320;
  const height = 185;
  const left = 36;
  const right = 12;
  const top = 18;
  const bottom = 38;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;

  const values = points.map(item => item.moyenne);
  let minValue = Math.min(...values);
  let maxValue = Math.max(...values);

  const margin =
    Math.max(
      (maxValue - minValue) * 0.25,
      0.05
    );

  minValue = Math.max(0, minValue - margin);
  maxValue += margin;

  if (maxValue === minValue) {
    maxValue = minValue + 0.1;
  }

  const xForIndex = index =>
    points.length === 1
      ? left + plotWidth / 2
      : left + (index / (points.length - 1)) * plotWidth;

  const yForValue = value =>
    top +
    ((maxValue - value) / (maxValue - minValue)) *
      plotHeight;

  const polyline =
    points
      .map(
        (item, index) =>
          `${xForIndex(index).toFixed(1)},${yForValue(item.moyenne).toFixed(1)}`
      )
      .join(' ');

  const yTicks = [0, 0.5, 1].map(fraction => {
    const value =
      maxValue - fraction * (maxValue - minValue);
    const y = top + fraction * plotHeight;

    return `
      <line
        x1="${left}"
        y1="${y.toFixed(1)}"
        x2="${width - right}"
        y2="${y.toFixed(1)}"
        class="player-stats-chart-grid"
      />
      <text
        x="${left - 6}"
        y="${(y + 3).toFixed(1)}"
        text-anchor="end"
        class="player-stats-chart-axis"
      >
        ${value.toFixed(2).replace('.', ',')}
      </text>
    `;
  }).join('');

  const pointMarkup =
    points.map((item, index) => {
      const x = xForIndex(index);
      const y = yForValue(item.moyenne);
      const dateLabel = formatShortChartDate(item.match.datum);

      return `
        <circle
          cx="${x.toFixed(1)}"
          cy="${y.toFixed(1)}"
          r="4"
          class="player-stats-chart-point"
        />
        <text
          x="${x.toFixed(1)}"
          y="${Math.max(11, y - 8).toFixed(1)}"
          text-anchor="middle"
          class="player-stats-chart-value"
        >
          ${item.moyenne.toFixed(3).replace('.', ',')}
        </text>
        <text
          x="${x.toFixed(1)}"
          y="${height - 12}"
          text-anchor="middle"
          class="player-stats-chart-date"
        >
          ${esc(dateLabel)}
        </text>
      `;
    }).join('');

  container.innerHTML = `
    <article class="dashboard-card player-stats-chart-card">
      <svg
        class="player-stats-chart"
        viewBox="0 0 ${width} ${height}"
        role="img"
        aria-label="Moyenne per gespeelde wedstrijd"
      >
        ${yTicks}

        <polyline
          points="${polyline}"
          class="player-stats-chart-line"
        />

        ${pointMarkup}
      </svg>
    </article>
  `;
}


function formatShortChartDate(value) {
  if (!value) {
    return '';
  }

  const date = new Date(`${value}T12:00:00`);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleDateString(
    'nl-BE',
    {
      day: '2-digit',
      month: '2-digit'
    }
  );
}


function renderPlayerStatsMatches(container, matches) {
  if (!container) {
    return;
  }

  container.innerHTML = '';

  if (!Array.isArray(matches) || !matches.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Nog geen gespeelde partijen gevonden</strong>
      </div>
    `;
    return;
  }

  matches.forEach(match => {
    const card = document.createElement('article');
    card.className = 'player-stats-table-match';

    const result =
      Number(match.bonus) === 1
        ? 'Winst'
        : Number(match.bonus) === 0.5
          ? 'Gelijk'
          : 'Verlies';

    const resultClass =
      result === 'Winst'
        ? 'win'
        : result === 'Gelijk'
          ? 'draw'
          : 'loss';

    const opponentTeam =
      match.thuis
        ? match.uitploeg
        : match.thuisploeg;

    card.innerHTML = `
      <div class="player-stats-table-meta">
        <span>
          ${formatDate(match.datum)}
          · Speelweek ${esc(match.speelweek)}
        </span>

        <strong class="player-stats-result ${resultClass}">
          ${result}
        </strong>
      </div>

      <div class="player-stats-opponent-block">
        <strong class="player-stats-opponent-team">
          ${esc(opponentTeam || 'Ploeg onbekend')}
        </strong>

        <span class="player-stats-opponent-name">
          ${esc(match.tegenstander || 'Tegenstander onbekend')}
        </span>
      </div>

      <div class="player-stats-wide-stats">
        <div>
          <small>TSP</small>
          <strong>${esc(match.tspWedstrijd ?? '–')}</strong>
        </div>

        <div>
          <small>GSP</small>
          <strong>${esc(match.gsp ?? '–')}</strong>
        </div>

        <div>
          <small>BRT</small>
          <strong>${esc(match.brt || '–')}</strong>
        </div>

        <div>
          <small>MOY</small>
          <strong>${formatMoyenne(match.moyenne)}</strong>
        </div>

        <div>
          <small>HR</small>
          <strong>${esc(match.hr ?? '–')}</strong>
        </div>

        <div class="player-stats-wide-ptn">
          <small>PTN</small>
          <strong>${formatStandNumber(match.ptn)}</strong>
        </div>
      </div>
    `;

    container.appendChild(card);
  });
}

function renderPlayerStatsRecords(container, records) {
  if (!container) {
    return;
  }

  const hoogsteReeks = records?.hoogsteReeks;
  const kortste = records?.kortsteWedstrijd;
  const hoogsteMoyenne = records?.hoogsteMoyenne;

  container.innerHTML = `
    <article class="dashboard-card">
      <div class="player-stats-summary">
        <div>
          <span>Hoogste reeks</span>
          <strong>${esc(hoogsteReeks?.waarde ?? '–')}</strong>
          <small>
            ${hoogsteReeks?.datum ? formatDate(hoogsteReeks.datum) : ''}
          </small>
        </div>

        <div>
          <span>Kortste wedstrijd</span>
          <strong>
            ${kortste?.waarde !== undefined && kortste?.waarde !== null
              ? `${esc(kortste.waarde)} brt`
              : '–'}
          </strong>
          <small>
            ${kortste?.datum ? formatDate(kortste.datum) : ''}
          </small>
        </div>

        <div>
          <span>Hoogste moyenne</span>
          <strong>${formatMoyenne(hoogsteMoyenne?.waarde)}</strong>
          <small>
            ${hoogsteMoyenne?.datum ? formatDate(hoogsteMoyenne.datum) : ''}
          </small>
        </div>
      </div>
    </article>
  `;
}


function renderPlayerStatsTsp(container, tsp) {
  if (!container) {
    return;
  }

  container.innerHTML = `
    <article class="dashboard-card">
      <div class="player-stats-summary">
        ${renderTspStat('Huidig', tsp?.huidig)}
        ${renderTspStat('Hoogste', tsp?.hoogste)}
        ${renderTspStat('Laagste', tsp?.laagste)}
      </div>
    </article>
  `;
}


function renderTspStat(label, item) {
  return `
    <div>
      <span>${esc(label)}</span>
      <strong>${esc(item?.waarde ?? '–')}</strong>
      <small>
        ${item?.datum ? formatDate(item.datum) : ''}
      </small>
    </div>
  `;
}


function renderPlayerStatsTspChanges(container, changes) {
  if (!container) {
    return;
  }

  if (!Array.isArray(changes) || !changes.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen TSP-wijzigingen gevonden</strong>
      </div>
    `;
    return;
  }

  container.innerHTML = '';

  [...changes].reverse().forEach(change => {
    const card = document.createElement('article');
    card.className = 'dashboard-card';

    card.innerHTML = `
      <div class="card-heading">
        <div>
          <span class="card-label">
            ${change.datum ? formatDate(change.datum) : 'Datum onbekend'}
          </span>
          <h3>
            TSP ${esc(change.oud ?? '–')}
            →
            ${esc(change.nieuw ?? '–')}
          </h3>
        </div>
      </div>

      ${
        change.opmerking
          ? `<p class="muted">${esc(change.opmerking)}</p>`
          : ''
      }
    `;

    container.appendChild(card);
  });
}


function renderPlayerStatsHistory(container, seasons) {
  if (!container) {
    return;
  }

  if (!Array.isArray(seasons) || !seasons.length) {
    container.innerHTML = `
      <div class="empty-state">
        <strong>Geen carrièrehistoriek gevonden</strong>
      </div>
    `;
    return;
  }

  const table = document.createElement('div');
  table.className = 'player-history-table';

  table.innerHTML = `
    <div class="player-history-row player-history-header">
      <span>Seizoen</span>
      <span>TSP</span>
      <span>MOY</span>
      <span>Wed.</span>
      <span>W</span>
      <span>V</span>
      <span>G</span>
      <span>ADL</span>
    </div>
  `;

  [...seasons].reverse().forEach(season => {
    const row = document.createElement('div');
    row.className = 'player-history-row';

    row.innerHTML = `
      <span><strong>${esc(season.seizoen)}</strong></span>
      <span>${esc(season.tsp)}</span>
      <span>${formatHistoryMoyenne(season.moyenne)}</span>
      <span>${esc(season.wedstrijden)}</span>
      <span>${esc(season.gewonnen)}</span>
      <span>${esc(season.verloren)}</span>
      <span>${esc(season.gelijk)}</span>
      <span>${formatHistoryAdl(season.gemiddeldeAdlPunten)}</span>
    `;

    table.appendChild(row);
  });

  container.innerHTML = '';
  container.appendChild(table);
}


function formatHistoryMoyenne(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return '–';
  }

  return number.toLocaleString(
    'nl-BE',
    {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4
    }
  );
}


function formatHistoryAdl(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return '–';
  }

  return number.toLocaleString(
    'nl-BE',
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }
  );
}


function formatMoyenne(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return '–';
  }

  return number.toLocaleString(
    'nl-BE',
    {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3
    }
  );
}



function bindMoreMenu() {
  const tspChangesButton = document.getElementById('tspChangesButton');
  if (tspChangesButton) {
    tspChangesButton.addEventListener('click', openTspChanges);
  }

  const tspChangesBackButton = document.getElementById('tspChangesBackButton');
  if (tspChangesBackButton) {
    tspChangesBackButton.addEventListener('click', () => showMainScreen('more'));
  }

  document.getElementById('tspChangesSearch')?.addEventListener('input', renderTspChanges);
  document.getElementById('tspChangesDivision')?.addEventListener('change', renderTspChanges);
  document.getElementById('tspChangesRefreshButton')?.addEventListener('click', () => loadTspChanges(true));

  const adminDashboardButton = document.getElementById('adminDashboardButton');
  if (adminDashboardButton) {
    adminDashboardButton.addEventListener('click', () => openAdminDashboard('more'));
  }

  searchOtherPlayer.addEventListener(
    'click',
    () => openPlayerSelect('view')
  );

  const recordsButton =
    document.getElementById('recordsButton');

  if (recordsButton) {
    recordsButton.addEventListener(
      'click',
      openRecords
    );
  }

  const recordsBackButton =
    document.getElementById('recordsBackButton');

  if (recordsBackButton) {
    recordsBackButton.addEventListener(
      'click',
      () => showMainScreen('more')
    );
  }

  const playerStatsButton =
    document.getElementById('playerStatsButton');

  if (playerStatsButton) {
    playerStatsButton.addEventListener(
      'click',
      () => openPlayerStats(currentPlayer)
    );
  }

  const playerStatsBackButton =
    document.getElementById('playerStatsBackButton');

  if (playerStatsBackButton) {
    playerStatsBackButton.addEventListener(
      'click',
      () => {
        viewedPlayer = null;
        showMainScreen('more');
      }
    );
  }

const venuesButton =
  document.getElementById('venuesButton');

if (venuesButton) {
  venuesButton.addEventListener(
    'click',
    openVenues
  );
}

const venuesBackButton =
  document.getElementById('venuesBackButton');

if (venuesBackButton) {
  venuesBackButton.addEventListener(
    'click',
    () => showMainScreen('more')
  );
}

  changePlayer.addEventListener('click', logOut);

  document
    .querySelectorAll('[data-coming]')
    .forEach(button => {
      button.addEventListener(
        'click',
        () => {
          alert(
            `${button.dataset.coming} wordt later gekoppeld.`
          );
        }
      );
    });
}

async function openTspChanges() {
  showOnly('tspChanges');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (!tspChangesLoaded) {
    await loadTspChanges();
  } else {
    renderTspChanges();
  }
}

async function loadTspChanges(force = false) {
  const status = document.getElementById('tspChangesStatus');
  const list = document.getElementById('tspChangesList');
  const summary = document.getElementById('tspChangesSummary');
  const refreshButton = document.getElementById('tspChangesRefreshButton');

  if (tspChangesLoading) return;
  if (tspChangesLoaded && !force) {
    renderTspChanges();
    return;
  }

  tspChangesLoading = true;
  if (refreshButton) {
    refreshButton.disabled = true;
    refreshButton.textContent = 'Laden...';
  }
  if (status) status.textContent = 'Officiële TSP-wijzigingen ophalen bij ADL2000...';
  if (summary) summary.textContent = '';
  if (list) {
    list.innerHTML = '<div class="empty-state"><strong>Wijzigingen worden geladen...</strong><span>De gegevens worden rechtstreeks bij ADL2000 opgehaald.</span></div>';
  }

  try {
    const response = await fetch(
      `${API_URL}/?type=wijziging-tsp&seizoen_id=9`,
      { cache: 'no-store' }
    );
    const data = await response.json();
    if (!response.ok || data.error) {
      throw new Error(data.message || `ADL2000 gaf HTTP ${response.status}.`);
    }

    tspChangesItems = Array.isArray(data.wijzigingen) ? data.wijzigingen : [];
    tspChangesLoaded = true;
    renderTspChanges();
    if (status) {
      status.textContent = `Bijgewerkt vanuit ADL2000 · Seizoen ${data.seizoen || '2026-27'}.`;
    }
  } catch (error) {
    console.error('TSP-wijzigingen konden niet geladen worden:', error);
    if (list) {
      list.innerHTML = `<div class="empty-state"><strong>Wijzigingen konden niet geladen worden</strong><span>${esc(error.message || 'Controleer je internetverbinding en probeer opnieuw.')}</span></div>`;
    }
    if (status) status.textContent = 'Gebruik Vernieuwen om opnieuw te proberen of open de officiële ADL-pagina.';
  } finally {
    tspChangesLoading = false;
    if (refreshButton) {
      refreshButton.disabled = false;
      refreshButton.textContent = 'Vernieuwen';
    }
  }
}

function renderTspChanges() {
  const list = document.getElementById('tspChangesList');
  const summary = document.getElementById('tspChangesSummary');
  const searchInput = document.getElementById('tspChangesSearch');
  const divisionSelect = document.getElementById('tspChangesDivision');
  if (!list) return;

  const query = normalize(searchInput?.value || '').trim();
  const division = String(divisionSelect?.value || '').trim().toUpperCase();

  const filtered = tspChangesItems.filter(item => {
    if (division && String(item.afdeling || '').toUpperCase() !== division) return false;
    if (!query) return true;
    const haystack = normalize([
      item.spelerNaam, item.ploeg, item.opmerking, item.statuut,
      item.afdeling, item.spelerId, item.tspOud, item.tspNieuw
    ].join(' '));
    return haystack.includes(query);
  });

  if (summary) {
    summary.textContent = `${filtered.length} van ${tspChangesItems.length} TSP-wijzigingen`;
  }

  if (!filtered.length) {
    list.innerHTML = `<div class="empty-state"><strong>${tspChangesItems.length ? 'Geen wijzigingen gevonden' : 'Geen TSP-wijzigingen beschikbaar'}</strong><span>${tspChangesItems.length ? 'Pas je zoekterm of afdelingsfilter aan.' : 'Er zijn momenteel geen gegevens teruggekomen van ADL2000.'}</span></div>`;
    return;
  }

  list.innerHTML = filtered.map((item, index) => {
    const oldValue = Number(item.tspOud);
    const newValue = Number(item.tspNieuw);
    const changeClass = Number.isFinite(oldValue) && Number.isFinite(newValue)
      ? (newValue > oldValue ? 'is-increase' : newValue < oldValue ? 'is-decrease' : 'is-same')
      : 'is-same';
    const arrow = changeClass === 'is-increase' ? '↑' : changeClass === 'is-decrease' ? '↓' : '→';
    const date = formatTspChangeDate(item.datum);
    const playerId = String(item.spelerId || '');

    return `
      <article class="tsp-change-card">
        <div class="tsp-change-card-head">
          <div class="tsp-change-player-wrap">
            <button class="tsp-change-player" type="button" data-tsp-player-id="${esc(playerId)}" data-tsp-player-name="${esc(item.spelerNaam || '')}" data-tsp-player-team="${esc(item.ploeg || '')}" data-tsp-player-division="${esc(item.afdeling || '')}">
              ${esc(item.spelerNaam || 'Onbekende speler')}
            </button>
            <span class="tsp-change-team">${esc(item.ploeg || 'Ploeg niet vermeld')}</span>
          </div>
          <span class="tsp-change-position">${index + 1}</span>
        </div>
        <div class="tsp-change-values ${changeClass}">
          <div class="tsp-change-value">
            <span>Oude TSP</span>
            <strong>${esc(item.tspOud ?? '–')}</strong>
          </div>
          <span class="tsp-change-arrow" aria-hidden="true">${arrow}</span>
          <div class="tsp-change-value tsp-change-value-new">
            <span>Nieuwe TSP</span>
            <strong>${esc(item.tspNieuw ?? '–')}</strong>
          </div>
        </div>
        <div class="tsp-change-meta">
          <span>${esc(date || 'Datum onbekend')}</span>
          <span>Afdeling ${esc(item.afdeling || '–')}</span>
          <span>Statuut: ${esc(item.statuut || '–')}</span>
          ${playerId ? `<span>ADL-ID ${esc(playerId)}</span>` : ''}
        </div>
        ${item.opmerking ? `<p class="tsp-change-comment">${esc(item.opmerking)}</p>` : ''}
      </article>
    `;
  }).join('');

  list.querySelectorAll('[data-tsp-player-id]').forEach(button => {
    button.addEventListener('click', () => {
      const id = button.dataset.tspPlayerId;
      if (!id) return;
      openOtherPlayerStats({
        id,
        naam: button.dataset.tspPlayerName || 'ADL-speler',
        team: button.dataset.tspPlayerTeam || '',
        afdeling: button.dataset.tspPlayerDivision || '',
        tsp: '–'
      });
    });
  });
}

function formatTspChangeDate(value) {
  const text = String(value ?? '').trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return text;
  const months = ['', 'jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  return `${match[3]} ${months[Number(match[2])] || match[2]} ${match[1]}`;
}

/* =========================================================
   BERICHTEN - ECHTE SUPABASE-BERICHTENDIENST
   ========================================================= */

function bindMessagingControls() {
  document.getElementById('homeMessagesButton')?.addEventListener('click', () => showMainScreen('messages'));
  document.getElementById('messagesBackButton')?.addEventListener('click', () => showMainScreen('home'));
  document.getElementById('messagesNotificationSettingsButton')?.addEventListener('click', openMessageNotificationSettings);
  document.getElementById('messageSettingsBackButton')?.addEventListener('click', () => showOnly('messages'));
  document.getElementById('requestPushPermissionButton')?.addEventListener('click', requestMessagePushPermission);
  document.getElementById('sendPushTestButton')?.addEventListener('click', sendPushTestNotification);
  ['notifyDirectMessages', 'notifyTeamMessages', 'notifyMatchReminders', 'notifyMatchResults']
    .forEach(id => document.getElementById(id)?.addEventListener('change', saveMessageNotificationPreferences));
  document.getElementById('messageChatBackButton')?.addEventListener('click', async () => {
    if (activeMessageChannel) await supabaseClient.removeChannel(activeMessageChannel);
    activeMessageChannel = null;
    activeMessageConversation = null;
    await showMainScreen('messages');
  });
  document.getElementById('newMessageButton')?.addEventListener('click', async () => {
    const panel = document.getElementById('newMessagePanel');
    if (panel) {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) {
        const input = document.getElementById('messageContactSearch');
        input?.focus();
        await searchMessageContacts();
      }
    }
  });
  document.getElementById('closeNewMessageButton')?.addEventListener('click', () => {
    const panel = document.getElementById('newMessagePanel');
    if (panel) panel.hidden = true;
  });
  document.getElementById('messageContactSearch')?.addEventListener('input', () => {
    clearTimeout(contactSearchTimer);
    contactSearchTimer = setTimeout(searchMessageContacts, 250);
  });
  document.querySelectorAll('[data-message-filter]').forEach(button => {
    button.addEventListener('click', () => {
      messageActiveFilter = button.dataset.messageFilter || 'all';
      document.querySelectorAll('[data-message-filter]').forEach(item => item.classList.toggle('active', item === button));
      renderMessageConversationList();
    });
  });
  document.getElementById('messageComposer')?.addEventListener('submit', sendSupabaseMessage);
}

async function openMessagesScreen() {
  messageActiveFilter = 'all';
  document.querySelectorAll('[data-message-filter]').forEach(button => {
    button.classList.toggle('active', button.dataset.messageFilter === 'all');
  });
  const panel = document.getElementById('newMessagePanel');
  if (panel) panel.hidden = true;
  const status = document.getElementById('messageLiveStatus');
  if (status) status.textContent = 'Je gesprekken worden geladen...';
  await loadSupabaseConversationList();
  startInboxRealtime();
}

async function loadSupabaseConversationList() {
  const container = document.getElementById('messageConversationList');
  if (!container || !authUser?.id) return;
  container.innerHTML = '<div class="message-empty-state"><strong>Gesprekken laden...</strong><p>Even geduld.</p></div>';
  try {
    const { data: memberships, error: memberError } = await supabaseClient
      .from('conversation_members')
      .select('conversation_id,last_read_at')
      .eq('user_id', authUser.id);
    if (memberError) throw memberError;

    const ids = (memberships || []).map(row => row.conversation_id);
    if (!ids.length) {
      liveMessageConversations = [];
      renderMessageConversationList();
      const status = document.getElementById('messageLiveStatus');
      if (status) status.textContent = 'Je hebt nog geen gesprekken. Start een persoonlijk gesprek of wacht tot je teamgroep is aangemaakt na goedkeuring.';
      return;
    }

    const [{ data: conversations, error: conversationError }, { data: participants, error: participantError }] = await Promise.all([
      supabaseClient.from('conversations').select('id,kind,title,created_at').in('id', ids),
      supabaseClient.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids)
    ]);
    if (conversationError) throw conversationError;
    if (participantError) throw participantError;

    const otherIds = [...new Set((participants || []).filter(row => row.user_id !== authUser.id).map(row => row.user_id))];
    let profileMap = new Map();
    if (otherIds.length) {
      const { data: profiles, error: profilesError } = await supabaseClient
        .from('profiles')
        .select('id,display_name,player_name,team_name')
        .in('id', otherIds);
      if (profilesError) throw profilesError;
      profileMap = new Map((profiles || []).map(profile => [profile.id, profile]));
    }

    const rows = await Promise.all((conversations || []).map(async conversation => {
      const membership = memberships.find(row => row.conversation_id === conversation.id);
      const conversationParticipants = (participants || []).filter(row => row.conversation_id === conversation.id);
      const other = conversationParticipants
        .filter(row => row.user_id !== authUser.id)
        .map(row => profileMap.get(row.user_id))
        .filter(Boolean)[0];
      const { data: latestMessages, error: lastError } = await supabaseClient
        .from('messages')
        .select('id,body,sender_id,created_at')
        .eq('conversation_id', conversation.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1);
      if (lastError) throw lastError;
      const latest = latestMessages?.[0] || null;
      const team = conversation.kind === 'team';
      const title = team
        ? (conversation.title || 'Teamgroep')
        : (other?.display_name || other?.player_name || 'Persoonlijk gesprek');
      const lastRead = membership?.last_read_at ? new Date(membership.last_read_at).getTime() : 0;
      const latestTime = latest?.created_at ? new Date(latest.created_at).getTime() : 0;
      return {
        id: conversation.id,
        type: team ? 'team' : 'direct',
        title,
        subtitle: team ? 'Teamgroep' : (other?.team_name || 'Privégesprek'),
        preview: latest?.body || 'Nog geen berichten',
        time: latest?.created_at ? formatMessageTime(latest.created_at) : '',
        unread: Boolean(latest && latest.sender_id !== authUser.id && latestTime > lastRead),
        latestAt: latestTime
      };
    }));

    liveMessageConversations = rows.sort((a, b) => b.latestAt - a.latestAt);
    renderMessageConversationList();
    const status = document.getElementById('messageLiveStatus');
    if (status) status.textContent = `${rows.length} gesprek(ken) · realtime ingeschakeld`;
  } catch (error) {
    container.innerHTML = `<div class="message-empty-state"><strong>Gesprekken konden niet geladen worden</strong><p>${esc(error.message)}</p></div>`;
    const status = document.getElementById('messageLiveStatus');
    if (status) status.textContent = 'Controleer je Supabase-verbinding en toegangsregels.';
  }
}

function renderMessageConversationList() {
  const container = document.getElementById('messageConversationList');
  if (!container) return;
  const rows = liveMessageConversations.filter(conversation =>
    messageActiveFilter === 'all' || conversation.type === messageActiveFilter
  );
  if (!rows.length) {
    container.innerHTML = '<div class="message-empty-state"><strong>Nog geen gesprekken</strong><p>Start een persoonlijk gesprek. Je teamgroep verschijnt zodra de eerste goedgekeurde speler van je team is gekoppeld.</p></div>';
    return;
  }
  container.innerHTML = rows.map(conversation => {
    const initials = conversation.type === 'team' ? 'TE' : 'PB';
    const typeLabel = conversation.type === 'team' ? 'TEAMGROEP' : 'PERSOONLIJK';
    return `
      <button class="message-conversation-card" type="button" data-open-live-chat="${esc(conversation.id)}">
        <span class="message-avatar ${conversation.type === 'team' ? 'team' : ''}">${initials}</span>
        <span class="message-conversation-main">
          <span class="message-conversation-topline"><strong>${esc(conversation.title)}</strong><small>${esc(conversation.time)}</small></span>
          <span class="message-conversation-label">${typeLabel}${conversation.unread ? ' · NIEUW' : ''}</span>
          <span class="message-conversation-preview">${esc(conversation.preview)}</span>
        </span>
        <span class="message-card-chevron">›</span>
      </button>`;
  }).join('');
  container.querySelectorAll('[data-open-live-chat]').forEach(button => {
    button.addEventListener('click', () => openSupabaseConversation(button.dataset.openLiveChat));
  });
}

async function searchMessageContacts() {
  const input = document.getElementById('messageContactSearch');
  const resultsBox = document.getElementById('messageContactResults');
  if (!input || !resultsBox || !authUser?.id) return;
  const term = normalize(input.value.trim());
  resultsBox.innerHTML = '<p class="muted">Goedgekeurde ADL2000-gebruikers laden...</p>';
  try {
    const { data, error } = await supabaseClient
      .from('profiles')
      .select('id,display_name,player_name,team_name,division')
      .eq('status', 'approved')
      .eq('role', 'player')
      .neq('id', authUser.id)
      .order('display_name', { ascending: true })
      .limit(250);
    if (error) throw error;
    const results = (data || []).filter(profile =>
      !term || normalize(`${profile.display_name || ''} ${profile.player_name || ''} ${profile.team_name || ''}`).includes(term)
    ).slice(0, 30);
    if (!results.length) {
      resultsBox.innerHTML = '<p class="muted">Geen goedgekeurde gebruiker gevonden.</p>';
      return;
    }
    resultsBox.innerHTML = results.map(profile => `
      <button class="player-result" type="button" data-contact-id="${esc(profile.id)}">
        <span class="player-result-name">${esc(profile.player_name || profile.display_name || 'ADL2000-gebruiker')}</span>
        <span class="player-result-info">${esc(profile.display_name || '')}${profile.team_name ? ` · ${esc(profile.team_name)}` : ''}</span>
      </button>`).join('');
    resultsBox.querySelectorAll('[data-contact-id]').forEach(button => {
      button.addEventListener('click', () => createSupabaseDirectConversation(button.dataset.contactId));
    });
  } catch (error) {
    resultsBox.innerHTML = `<p class="muted">Gebruikers konden niet geladen worden: ${esc(error.message)}</p>`;
  }
}

async function createSupabaseDirectConversation(otherUserId) {
  const resultsBox = document.getElementById('messageContactResults');
  if (resultsBox) resultsBox.textContent = 'Privégesprek wordt geopend...';
  try {
    const { data, error } = await supabaseClient.rpc('create_direct_conversation', {
      p_other_user_id: otherUserId
    });
    if (error) throw error;
    const panel = document.getElementById('newMessagePanel');
    if (panel) panel.hidden = true;
    const input = document.getElementById('messageContactSearch');
    if (input) input.value = '';
    await loadSupabaseConversationList();
    await openSupabaseConversation(data);
  } catch (error) {
    if (resultsBox) resultsBox.textContent = error.message;
  }
}

async function openSupabaseConversation(conversationId) {
  const conversation = liveMessageConversations.find(row => row.id === conversationId);
  activeMessageConversation = conversation || { id: conversationId, type: 'direct', title: 'Gesprek', subtitle: 'ADL2000' };
  const title = document.getElementById('messageChatTitle');
  const subtitle = document.getElementById('messageChatSubtitle');
  const avatar = document.getElementById('messageChatAvatar');
  if (title) title.textContent = activeMessageConversation.title;
  if (subtitle) subtitle.textContent = activeMessageConversation.subtitle || (activeMessageConversation.type === 'team' ? 'Teamgroep' : 'Privégesprek');
  if (avatar) {
    avatar.textContent = activeMessageConversation.type === 'team' ? 'TE' : 'PB';
    avatar.classList.toggle('team', activeMessageConversation.type === 'team');
  }
  const status = document.getElementById('messageChatStatus');
  if (status) status.textContent = 'Berichten laden...';
  showOnly('messageChat');
  await loadSupabaseMessages(conversationId);
  await supabaseClient.rpc('mark_conversation_read', { p_conversation_id: conversationId });
  if (activeMessageChannel) await supabaseClient.removeChannel(activeMessageChannel);
  activeMessageChannel = supabaseClient
    .channel(`adl2000-conversation-${conversationId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'messages',
      filter: `conversation_id=eq.${conversationId}`
    }, async payload => {
      if (payload.new?.sender_id !== authUser?.id) {
        await loadSupabaseMessages(conversationId);
        await supabaseClient.rpc('mark_conversation_read', { p_conversation_id: conversationId });
      }
      await loadSupabaseConversationList();
    })
    .subscribe();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function loadSupabaseMessages(conversationId) {
  const thread = document.getElementById('messageThread');
  if (!thread) return;
  thread.innerHTML = '<div class="message-system-row"><span>Berichten laden...</span></div>';
  try {
    const { data, error } = await supabaseClient
      .from('messages')
      .select('id,conversation_id,sender_id,body,created_at,profiles(display_name,player_name)')
      .eq('conversation_id', conversationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(500);
    if (error) throw error;
    renderSupabaseMessageThread(data || []);
    const status = document.getElementById('messageChatStatus');
    if (status) status.textContent = 'Berichten worden live bijgewerkt.';
  } catch (error) {
    thread.innerHTML = `<div class="message-system-row"><span>${esc(error.message)}</span></div>`;
    const status = document.getElementById('messageChatStatus');
    if (status) status.textContent = 'Berichten konden niet geladen worden.';
  }
}

function renderSupabaseMessageThread(messages) {
  const thread = document.getElementById('messageThread');
  if (!thread) return;
  if (!messages.length) {
    thread.innerHTML = '<div class="message-system-row"><span>Dit gesprek is gestart. Verstuur het eerste bericht.</span></div>';
    return;
  }
  thread.innerHTML = messages.map(message => {
    if (!message.sender_id) {
      return `<div class="message-system-row"><span>${esc(message.body)}</span></div>`;
    }
    const own = message.sender_id === authUser?.id;
    return `<div class="message-row ${own ? 'outgoing' : 'incoming'}"><div class="message-bubble">${!own ? `<small>${esc(message.profiles?.player_name || message.profiles?.display_name || 'ADL2000-gebruiker')}</small>` : ''}<p>${esc(message.body)}</p><time>${esc(formatMessageTime(message.created_at))}</time></div></div>`;
  }).join('');
  thread.scrollTop = thread.scrollHeight;
}

async function sendSupabaseMessage(event) {
  event.preventDefault();
  const input = document.getElementById('messageComposerInput');
  const body = input?.value.trim();
  if (!body || !activeMessageConversation || !authUser?.id) return;
  const button = document.getElementById('sendMessageButton');
  if (button) button.disabled = true;
  try {
    // Maak het bericht-ID vooraf aan zodat de Edge Function exact dit
    // bericht kan valideren en niet op basis van 'het laatste bericht' hoeft te zoeken.
    const messageId = crypto.randomUUID();
    const { error } = await supabaseClient.from('messages').insert({
      id: messageId,
      conversation_id: activeMessageConversation.id,
      sender_id: authUser.id,
      body
    });
    if (error) throw error;

    if (input) input.value = '';
    const note = document.getElementById('messageComposerNote');
    if (note) note.textContent = 'Bericht verzonden.';

    // Pushmeldingen worden server-side verstuurd. Een fout in de pushdienst
    // maakt het reeds opgeslagen chatbericht niet ongedaan.
    supabaseClient.functions.invoke('send-message-push', {
      body: { message_id: messageId }
    }).then(({ data, error: pushError }) => {
      if (pushError) {
        console.warn('ADL2000 pushmelding voor bericht kon niet worden gestart:', pushError);
      } else if (data?.failed > 0) {
        console.warn('Een of meer ADL2000-pushmeldingen zijn niet afgeleverd:', data);
      }
    }).catch(error => {
      console.warn('ADL2000 pushmelding voor bericht mislukt:', error);
    });

    await loadSupabaseMessages(activeMessageConversation.id);
    await loadSupabaseConversationList();
  } catch (error) {
    const note = document.getElementById('messageComposerNote');
    if (note) note.textContent = `Bericht kon niet worden verstuurd: ${error.message}`;
  } finally {
    if (button) button.disabled = false;
  }
}

function startInboxRealtime() {
  if (!supabaseClient || !authUser?.id || inboxMessageChannel) return;
  inboxMessageChannel = supabaseClient
    .channel(`adl2000-inbox-${authUser.id}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async payload => {
      await loadSupabaseConversationList();
      if (activeMessageConversation?.id === payload.new?.conversation_id) {
        await loadSupabaseMessages(activeMessageConversation.id);
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${authUser.id}` }, loadSupabaseConversationList)
    .subscribe();
}

function formatMessageTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('nl-BE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

const MESSAGE_NOTIFICATION_PREFS_KEY = 'adl2000MessageNotificationPrefs';

function getMessageNotificationPreferences() {
  const defaults = { direct: true, team: true, reminders: true, results: true };
  try {
    const saved = JSON.parse(localStorage.getItem(MESSAGE_NOTIFICATION_PREFS_KEY) || '{}');
    return { ...defaults, ...saved };
  } catch {
    return defaults;
  }
}

async function loadMessageNotificationPreferences() {
  const defaults = getMessageNotificationPreferences();
  if (!authUser?.id) return defaults;
  const { data, error } = await supabaseClient
    .from('notification_preferences')
    .select('private_messages,team_messages,match_reminders,match_results')
    .eq('user_id', authUser.id)
    .maybeSingle();
  if (error) throw error;
  const preferences = data ? {
    direct: data.private_messages,
    team: data.team_messages,
    reminders: data.match_reminders,
    results: data.match_results
  } : defaults;
  localStorage.setItem(MESSAGE_NOTIFICATION_PREFS_KEY, JSON.stringify(preferences));
  return preferences;
}

async function saveMessageNotificationPreferences() {
  const preferences = {
    direct: Boolean(document.getElementById('notifyDirectMessages')?.checked),
    team: Boolean(document.getElementById('notifyTeamMessages')?.checked),
    reminders: Boolean(document.getElementById('notifyMatchReminders')?.checked),
    results: Boolean(document.getElementById('notifyMatchResults')?.checked)
  };
  localStorage.setItem(MESSAGE_NOTIFICATION_PREFS_KEY, JSON.stringify(preferences));
  const status = document.getElementById('messageNotificationSaveStatus');
  if (!authUser?.id) {
    if (status) status.textContent = 'Je moet aangemeld zijn om instellingen te bewaren.';
    return;
  }
  try {
    const { error } = await supabaseClient.from('notification_preferences').upsert({
      user_id: authUser.id,
      private_messages: preferences.direct,
      team_messages: preferences.team,
      match_reminders: preferences.reminders,
      match_results: preferences.results,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' });
    if (error) throw error;
    if (status) status.textContent = 'Je meldingsvoorkeuren zijn opgeslagen in Supabase.';
  } catch (error) {
    if (status) status.textContent = `Instellingen konden niet worden opgeslagen: ${error.message}`;
  }
}

async function openMessageNotificationSettings() {
  const status = document.getElementById('messageNotificationSaveStatus');
  try {
    const preferences = await loadMessageNotificationPreferences();
    const mapping = {
      notifyDirectMessages: preferences.direct,
      notifyTeamMessages: preferences.team,
      notifyMatchReminders: preferences.reminders,
      notifyMatchResults: preferences.results
    };
    Object.entries(mapping).forEach(([id, checked]) => {
      const input = document.getElementById(id);
      if (input) input.checked = checked;
    });
    if (status) status.textContent = 'Je instellingen worden per account bewaard.';
  } catch (error) {
    if (status) status.textContent = error.message;
  }
  updateMessagePushPermissionStatus();
  showOnly('messageSettings');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateMessagePushPermissionStatus(message = '') {
  const status = document.getElementById('pushPermissionStatus');
  const button = document.getElementById('requestPushPermissionButton');
  if (!status || !button) return;
  if (!('Notification' in window)) {
    status.textContent = 'Deze browser ondersteunt geen webpushmeldingen.';
    button.disabled = true;
    return;
  }
  button.disabled = false;
  if (message) status.textContent = message;
  else if (Notification.permission === 'granted') {
    status.textContent = 'Browsertoestemming is verleend. Activeer de pushregistratie om dit toestel aan je ADL2000-account te koppelen.';
    button.textContent = 'Pushregistratie activeren';
    button.disabled = false;
  } else if (Notification.permission === 'denied') {
    status.textContent = 'Meldingen zijn door de browser geblokkeerd. Pas dit aan via de site-instellingen van je browser.';
    button.textContent = 'Geblokkeerd in browser';
    button.disabled = true;
  } else {
    status.textContent = 'Je browser heeft nog geen toestemming voor meldingen.';
    button.textContent = 'Toestemming geven';
  }
}

function vapidPublicKeyBytes(base64UrlKey) {
  const padding = '='.repeat((4 - base64UrlKey.length % 4) % 4);
  const base64 = (base64UrlKey + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from(raw, character => character.charCodeAt(0));
}

async function saveCurrentPushSubscription(subscription) {
  if (!supabaseClient || !authUser?.id) throw new Error('Meld je eerst aan bij ADL2000.');
  if (!activeSupabaseDeviceId) await registerSupabaseDevice();

  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const authKey = json.keys?.auth;
  if (!subscription.endpoint || !p256dh || !authKey) {
    throw new Error('De browser gaf geen volledige pushabonnementsgegevens terug.');
  }

  const { error } = await supabaseClient
    .from('push_subscriptions')
    .upsert({
      user_id: authUser.id,
      device_id: activeSupabaseDeviceId,
      endpoint: subscription.endpoint,
      p256dh,
      auth_key: authKey,
      disabled_at: null,
      updated_at: new Date().toISOString()
    }, { onConflict: 'device_id' });

  if (error) throw error;
}

function pushSubscriptionUsesCurrentVapidKey(subscription) {
  // Een bestaande browser-subscription blijft aan de VAPID-public key
  // gekoppeld waarmee ze oorspronkelijk werd aangemaakt. Vergelijk die
  // sleutel expliciet zodat een oud abonnement na een sleutelwissel wordt
  // vervangen in plaats van opnieuw naar Supabase te worden opgeslagen.
  const existingKey = subscription?.options?.applicationServerKey;
  if (!existingKey) return false;

  const existingBytes = new Uint8Array(existingKey);
  const expectedBytes = vapidPublicKeyBytes(VAPID_PUBLIC_KEY);
  if (existingBytes.length !== expectedBytes.length) return false;

  for (let index = 0; index < expectedBytes.length; index += 1) {
    if (existingBytes[index] !== expectedBytes[index]) return false;
  }
  return true;
}

async function requestMessagePushPermission() {
  if (!('Notification' in window) || !('PushManager' in window)) {
    updateMessagePushPermissionStatus('Deze browser ondersteunt geen webpushmeldingen.');
    return;
  }
  if (!window.isSecureContext) {
    updateMessagePushPermissionStatus('Pushregistratie werkt alleen via HTTPS of localhost.');
    return;
  }
  if (!supabaseClient || !authUser?.id) {
    updateMessagePushPermissionStatus('Meld je eerst aan met je ADL2000-account.');
    return;
  }

  const button = document.getElementById('requestPushPermissionButton');
  if (button) button.disabled = true;
  try {
    const permission = Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

    if (permission !== 'granted') {
      updateMessagePushPermissionStatus(permission === 'denied'
        ? 'Je hebt meldingen geweigerd. Je kunt dit later wijzigen via de browserinstellingen.'
        : 'Je hebt de toestemmingsvraag gesloten zonder keuze.');
      return;
    }

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();

    if (subscription && !pushSubscriptionUsesCurrentVapidKey(subscription)) {
      updateMessagePushPermissionStatus('Het bestaande pushabonnement wordt vernieuwd...');

      // Markeer de oude serverregistratie als uitgeschakeld. De nieuwe
      // subscription wordt hieronder onder hetzelfde device_id opgeslagen.
      if (activeSupabaseDeviceId) {
        const { error: disableError } = await supabaseClient
          .from('push_subscriptions')
          .update({
            disabled_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
          .eq('user_id', authUser.id)
          .eq('device_id', activeSupabaseDeviceId);
        if (disableError) throw disableError;
      }

      const unsubscribed = await subscription.unsubscribe();
      if (!unsubscribed) {
        throw new Error('Het oude pushabonnement kon niet worden verwijderd. Probeer opnieuw.');
      }
      subscription = null;
    }

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidPublicKeyBytes(VAPID_PUBLIC_KEY)
      });
    }

    await saveCurrentPushSubscription(subscription);
    updateMessagePushPermissionStatus('Pushregistratie is vernieuwd en aan je ADL2000-account gekoppeld. De testverzending kan nu opnieuw geprobeerd worden.');
    const status = document.getElementById('pushPermissionStatus');
    if (status) status.dataset.pushRegistered = 'true';
    if (button) button.textContent = 'Toestel geregistreerd';
  } catch (error) {
    console.error('ADL2000 pushregistratie:', error);
    updateMessagePushPermissionStatus(`Pushregistratie is niet gelukt: ${error.message}`);
  } finally {
    if (button) button.disabled = Notification.permission === 'denied';
  }
}

async function sendPushTestNotification() {
  const button = document.getElementById('sendPushTestButton');
  const status = document.getElementById('pushTestStatus');
  if (!supabaseClient || !authUser?.id) {
    if (status) status.textContent = 'Meld je eerst aan bij ADL2000.';
    return;
  }
  if (button) button.disabled = true;
  if (status) status.textContent = 'Testmelding wordt verstuurd...';
  try {
    const { data, error } = await supabaseClient.functions.invoke('send-push-test', {
      body: {
        title: 'ADL2000 - testmelding',
        body: 'Goed nieuws! Pushmeldingen werken op dit toestel.',
        url: '/'
      }
    });
    if (error) throw error;
    if (!data?.success || Number(data.sent) < 1) {
      throw new Error(data?.error || data?.message || 'De testmelding kon niet worden afgeleverd.');
    }
    if (status) status.textContent = `Gelukt! De testmelding is verstuurd naar ${data.sent} toestel(len).`;
  } catch (error) {
    console.error('ADL2000 testpush:', error);
    if (status) status.textContent = `Testmelding mislukt: ${error.message || 'Onbekende fout'}`;
  } finally {
    if (button) button.disabled = false;
  }
}

async function openTeamDetail(afdeling, team, returnScreen = 'stand') {
  showOnly('teamDetail');

  teamDetailTitle.textContent = team;
  teamDetailDescription.textContent =
    `Afdeling ${afdeling}`;

  teamDetailContent.innerHTML = `
    <div class="loading-box">
      Ploeggegevens laden...
    </div>
  `;

  teamDetailBackButton.onclick = () => {
  if (returnScreen === 'venues') {
    openVenues();
    return;
  }

  showMainScreen(returnScreen);
};

  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });

  try {
    const response = await fetch(
      `${API_URL}/?type=ploegen` +
      `&afdeling=${encodeURIComponent(afdeling)}`
    );

    if (!response.ok) {
      throw new Error(
        `Ploeggegevens ${response.status}`
      );
    }

    const data = await response.json();

    const ploeg = (data.ploegen || []).find(
      item =>
        normalize(item.team) ===
        normalize(team)
    );

    if (!ploeg) {
      throw new Error(
        `Ploeg niet gevonden: ${team}`
      );
    }

    renderTeamDetail(ploeg);

  } catch (error) {
    console.error(error);

    teamDetailContent.innerHTML = `
      <div class="empty-state">
        <strong>Ploeggegevens konden niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}


function renderTeamDetail(ploeg) {
  const kapitein = ploeg.kapitein || null;
  const lokaal = ploeg.lokaal || {};
  const spelers = Array.isArray(ploeg.spelers)
    ? ploeg.spelers
    : [];

  const adres = [
    lokaal.straat,
    [lokaal.postcode, lokaal.gemeente]
      .filter(Boolean)
      .join(' ')
  ]
    .filter(Boolean)
    .join(', ');

  const routeUrl = adres
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adres)}`
    : '';

  teamDetailContent.innerHTML = `
    <article class="dashboard-card team-detail-summary">
      <span class="card-label">Ploeg</span>
      <h3>${esc(ploeg.team)}</h3>

      <div class="team-detail-meta">
        <span>
          <small>Afdeling</small>
          <strong>${esc(ploeg.afdeling)}</strong>
        </span>

        <span>
          <small>Speeldag</small>
          <strong>${esc(ploeg.speeldag || '–')}</strong>
        </span>

        <span>
          <small>Uur</small>
          <strong>${esc(ploeg.uur || '–')}</strong>
        </span>
      </div>
    </article>

    <article class="dashboard-card">
      <span class="card-label">Speellokaal</span>
      <h3 class="team-detail-heading">
        ${esc(lokaal.naam || 'Onbekend')}
      </h3>

      ${
        adres
          ? `
            <p class="team-detail-address">
              ${esc(lokaal.straat || '')}<br>
              ${esc(
                [lokaal.postcode, lokaal.gemeente]
                  .filter(Boolean)
                  .join(' ')
              )}
            </p>
          `
          : ''
      }

      ${
        lokaal.telefoon
          ? `
            <a
              class="team-detail-contact"
              href="tel:${esc(
                String(lokaal.telefoon)
                  .replace(/[^\d+]/g, '')
              )}"
            >
              ☎ ${esc(lokaal.telefoon)}
            </a>
          `
          : ''
      }

      ${
        routeUrl
          ? `
            <a
              class="team-detail-route"
              href="${esc(routeUrl)}"
              target="_blank"
              rel="noopener noreferrer"
            >
              Route bekijken
            </a>
          `
          : ''
      }
    </article>

    ${
      kapitein
        ? `
          <article class="dashboard-card">
            <span class="card-label">Kapitein</span>
            <h3 class="team-detail-heading">
              ${esc(kapitein.naam)}
            </h3>

            <div class="team-detail-contact-list">
              ${
                kapitein.gsm
                  ? `
                    <a
                      href="tel:${esc(
                        String(kapitein.gsm)
                          .replace(/[^\d+]/g, '')
                      )}"
                    >
                      ☎ ${esc(kapitein.gsm)}
                    </a>
                  `
                  : ''
              }

              ${
                kapitein.email
                  ? `
                    <a href="mailto:${esc(kapitein.email)}">
                      ✉ ${esc(kapitein.email)}
                    </a>
                  `
                  : ''
              }
            </div>
          </article>
        `
        : ''
    }

    <article class="dashboard-card">
      <div class="team-detail-player-heading">
        <div>
          <span class="card-label">Ploeg</span>
          <h3>Spelers</h3>
        </div>

        <strong>${spelers.length}</strong>
      </div>

      <div class="team-detail-players">
        ${spelers.map(speler => `
          <button
            class="team-detail-player"
            type="button"
            data-team-player-id="${esc(speler.id)}"
          >
            <span>
              <strong>${esc(speler.naam)}</strong>
              ${
                speler.kapitein
                  ? '<small>Kapitein</small>'
                  : ''
              }
            </span>

            <span class="team-player-tsp">
              <small>TSP</small>
              <strong>${esc(speler.tsp)}</strong>
            </span>
          </button>
        `).join('')}
      </div>
    </article>
  `;

  teamDetailContent
    .querySelectorAll('[data-team-player-id]')
    .forEach(button => {
      button.addEventListener('click', () => {
        const speler = spelers.find(
          item =>
            String(item.id) ===
            String(button.dataset.teamPlayerId)
        );

        if (!speler) {
          return;
        }

        openOtherPlayerStats({
          id: speler.id,
          naam: speler.naam,
          tsp: speler.tsp,
          team: ploeg.team,
          afdeling: ploeg.afdeling
        });
      });
    });
}

async function openVenues() {
  showOnly('venues');

  const container =
    document.getElementById('venuesContent');

  container.innerHTML = `
    <div class="loading-box">
      Speellokalen laden...
    </div>
  `;

  window.scrollTo({
    top: 0,
    behavior: 'smooth'
  });

  try {
    const afdelingen =
      ['A', 'B', 'C', 'D', 'E'];

    const resultaten =
      await Promise.all(
        afdelingen.map(async afdeling => {
          const response = await fetch(
            `${API_URL}/?type=ploegen` +
            `&afdeling=${encodeURIComponent(afdeling)}`
          );

          if (!response.ok) {
            throw new Error(
              `Afdeling ${afdeling}: ${response.status}`
            );
          }

          return response.json();
        })
      );

    const ploegen =
      resultaten.flatMap(data =>
        data.ploegen || []
      );

    renderVenues(
      container,
      ploegen
    );

  } catch (error) {
    console.error(error);

    container.innerHTML = `
      <div class="empty-state">
        <strong>Speellokalen konden niet geladen worden</strong>
        <p>Probeer het later opnieuw.</p>
      </div>
    `;
  }
}


function renderVenues(container, ploegen) {
  const afdelingen =
    ['A', 'B', 'C', 'D', 'E'];

  container.innerHTML = `
    <div class="segmented venues-segments">
      ${afdelingen.map((afdeling, index) => `
        <button
          class="segment ${index === 0 ? 'active' : ''}"
          type="button"
          data-venue-division="${afdeling}"
        >
          ${afdeling}
        </button>
      `).join('')}
    </div>

    <div id="venuesList"></div>
  `;

  const list =
    document.getElementById('venuesList');

  const showDivision = afdeling => {
    container
      .querySelectorAll('[data-venue-division]')
      .forEach(button => {
        button.classList.toggle(
          'active',
          button.dataset.venueDivision === afdeling
        );
      });

    const afdelingPloegen =
      ploegen.filter(
        ploeg =>
          String(ploeg.afdeling) === afdeling
      );

    list.innerHTML = '';

    afdelingPloegen.forEach(ploeg => {
      const lokaal =
        ploeg.lokaal || {};

      const adres =
        [
          lokaal.straat,
          [
            lokaal.postcode,
            lokaal.gemeente
          ]
            .filter(Boolean)
            .join(' ')
        ]
          .filter(Boolean)
          .join(', ');

      const card =
        document.createElement('article');

      card.className =
        'dashboard-card venue-card';

      card.innerHTML = `
        <button
          class="venue-team-button"
          type="button"
        >
          <span class="card-label">
            Afdeling ${esc(ploeg.afdeling)}
          </span>

          <strong>
            ${esc(ploeg.team)}
          </strong>

          <span class="venue-arrow">›</span>
        </button>

        <div class="venue-info">
          <h3>
            ${esc(lokaal.naam || 'Onbekend lokaal')}
          </h3>

          ${
            adres
              ? `
                <p>
                  ${esc(lokaal.straat || '')}<br>
                  ${esc(
                    [
                      lokaal.postcode,
                      lokaal.gemeente
                    ]
                      .filter(Boolean)
                      .join(' ')
                  )}
                </p>
              `
              : ''
          }

          <div class="venue-meta">
            <span>
              ${esc(ploeg.speeldag || '–')}
            </span>

            <span>
              ${esc(ploeg.uur || '–')}
            </span>
          </div>
        </div>

        <div class="venue-actions">
          ${
            lokaal.telefoon
              ? `
                <a
                  href="tel:${esc(
                    String(lokaal.telefoon)
                      .replace(/[^\d+]/g, '')
                  )}"
                >
                  Bellen
                </a>
              `
              : ''
          }

          ${
            adres
              ? `
                <a
                  href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adres)}"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Route
                </a>
              `
              : ''
          }
        </div>
      `;

      card
        .querySelector('.venue-team-button')
        .addEventListener('click', () => {
          openTeamDetail(
            ploeg.afdeling,
            ploeg.team,
            'venues'
          );
        });

      list.appendChild(card);
    });
  };

  container
    .querySelectorAll('[data-venue-division]')
    .forEach(button => {
      button.addEventListener('click', () => {
        showDivision(
          button.dataset.venueDivision
        );
      });
    });

  showDivision('A');
}

function showAppUpdateMessage() {
  const lastSeenVersion =
    localStorage.getItem(APP_VERSION_STORAGE_KEY);

  if (lastSeenVersion === APP_VERSION) {
    return;
  }

  localStorage.setItem(
    APP_VERSION_STORAGE_KEY,
    APP_VERSION
  );

  alert(
  "🎉 Wat is er nieuw in ADL2000?\n\n" +
  "• 💬 Pushmeldingen bij nieuwe privéberichten\n" +
  "• 👥 Pushmeldingen bij nieuwe teamberichten\n" +
  "• 🔕 Meldingsvoorkeuren voor privé- en teamberichten worden gerespecteerd\n" +
  "• 🔐 Server controleert afzender, gesprek en ontvangers voordat een push wordt verstuurd\n" +
  "• 📱 Pushmeldingen worden verstuurd naar actieve, geregistreerde toestellen\n\n" +
  "Zorg dat pushmeldingen op je toestel geactiveerd zijn in ADL2000."
);
}


function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) {
    return;
  }

  window.addEventListener(
    'load',
    async () => {
      try {
        const registration =
          await navigator.serviceWorker.register(
            './sw.js',
            {
              updateViaCache: 'none'
            }
          );

        /*
         * Vraag bij iedere echte paginalaad expliciet of er
         * een nieuwere service worker beschikbaar is.
         */
        await registration.update();

        /*
         * Als een nieuwe worker de controle overneemt,
         * herladen we één keer zodat index/app/style meteen
         * uit de nieuwe versie komen.
         */
        let refreshing = false;

        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => {
            if (refreshing) {
              return;
            }

            refreshing = true;
            window.location.reload();
          }
        );

      } catch (error) {
        console.error(
          'Service worker kon niet geregistreerd of bijgewerkt worden:',
          error
        );
      }
    }
  );
}
    
function bindLiveScores() {
  const liveScoresButton =
    document.getElementById('liveScoresButton');

  const liveScoresBackButton =
    document.getElementById('liveScoresBackButton');

  const hyperscoreClubButtons =
    document.querySelectorAll('.hyperscore-club-button');

  liveScoresButton.addEventListener('click', () => {
    showOnly('liveScores');
    window.scrollTo(0, 0);
  });

  liveScoresBackButton.addEventListener('click', () => {
    showMainScreen('more');
  });

  hyperscoreClubButtons.forEach(button => {
    button.addEventListener('click', () => {
      const clubId =
        button.dataset.clubId;

      window.open(
        `https://opdemeir-tornooi-webapp.appspot.com/online-scores.htm?club=${clubId}`,
        '_blank',
        'noopener,noreferrer'
      );
    });
  });
}