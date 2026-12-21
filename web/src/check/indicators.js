// Words that account-stealing programs carry, because they go looking for these files and send what they find
// (/check). Found as text inside a file, each one is an indicator to weigh, never a verdict: a program with a browser
// inside (an Electron app, for one) mentions the browser's files too. The plain explanation of each is in text.js.
//
// Each group is one line on the page. `only` limits a group to files of those families: "DownloadString" means
// little inside a .NET program, where Convert.FromBase64String is everyday code, and a lot inside a .bat file.

export const INDICATORS = [
  // Browsers: saved passwords, the key that unlocks them, cookies (open sessions), autofill and cards.
  { id: 'login-data', words: ['Login Data'] },
  { id: 'browser-key', words: ['Local State', 'encrypted_key', 'app_bound_encrypted_key'] },
  { id: 'cookies', words: ['\\Network\\Cookies', '\\Cookies', 'cookies.sqlite'] },
  { id: 'web-data', words: ['Web Data'] },
  { id: 'firefox', words: ['logins.json', 'key4.db', 'key3.db'] },
  { id: 'browser-folders', words: ['Google\\Chrome\\User Data', 'Microsoft\\Edge\\User Data', 'BraveSoftware\\Brave-Browser', 'Opera Software\\Opera', 'Yandex\\YandexBrowser', 'Mozilla\\Firefox\\Profiles'] },
  // Discord: the folder where its login token is kept, the prefix of an encrypted token, its other versions.
  { id: 'discord-token', words: ['Local Storage\\leveldb', 'dQw4w9WgXcQ:', 'discordcanary', 'discordptb'] },
  // Telegram Desktop's session folder and key file.
  { id: 'telegram-session', words: ['Telegram Desktop\\tdata', '\\tdata\\', 'key_datas'] },
  // Game accounts.
  { id: 'roblox-cookie', words: ['ROBLOSECURITY'] },
  // Steam: the list of signed-in accounts, its settings file with the saved logins, the sentry files that vouch for a PC.
  { id: 'steam-session', words: ['loginusers.vdf', 'config.vdf', 'ssfn*'] },
  { id: 'minecraft', words: ['launcher_accounts'] },
  // Crypto wallets: desktop wallets' files, and wallet add-ons for Chrome by name and by id (MetaMask, Phantom, Coinbase
  // Wallet, Binance Wallet, TronLink, Trust Wallet, Ronin). Bare words that are also game names (Phantom, Exodus) are
  // left out: a cheat for Metro Exodus or Phantom Forces would carry them.
  { id: 'wallets', words: ['wallet.dat', 'exodus.wallet', 'Electrum\\wallets', 'Atomic\\Local Storage', 'Atomic Wallet', 'Ethereum\\keystore', 'Coinomi\\wallets'] },
  {
    id: 'wallet-extensions',
    words: ['MetaMask', 'Trust Wallet', 'TronLink', 'nkbihfbeogaeaoehlefnkodbefgpgknn', 'bfnaelmomeimhlpmgjnjophhpkkoljpa', 'hnfanknocfeofbddgcijnmhnfnkdnaad', 'fhbohimaelbohpjbbldcngcnapndodjp', 'ibnejdfjmmkpcnlpebklmnkoeoihofec', 'egjidjbpglichdcondbcbdnbeeppgdph', 'fnjhmkhhmkbjkkabndcnnogagogbneec'],
  },
  // Where the stolen data goes: a Discord webhook or a Telegram bot.
  { id: 'discord-webhook', words: ['discord.com/api/webhooks', 'discordapp.com/api/webhooks'] },
  { id: 'telegram-bot', words: ['api.telegram.org/bot'] },
  // Switching Microsoft Defender off, or telling it to ignore a folder.
  { id: 'defender-off', words: ['Add-MpPreference', 'Set-MpPreference', 'DisableRealtimeMonitoring', 'ExclusionPath'] },
  // Scripts and shortcuts that download something, or run hidden or encoded commands.
  { id: 'downloads', words: ['DownloadString', 'DownloadFile', 'Invoke-WebRequest', 'Start-BitsTransfer', 'bitsadmin', 'certutil', 'Net.WebClient'], only: ['script', 'shortcut', 'text', 'html'] },
  { id: 'hidden-run', words: ['-EncodedCommand', 'FromBase64String', '-WindowStyle Hidden', '-w hidden'], only: ['script', 'shortcut', 'text', 'html'] },
];

/** Every word, with its indicator's id, for the Matcher. */
export const INDICATOR_WORDS = INDICATORS.flatMap((i) => i.words.map((word) => ({ id: i.id, word })));

/** The hits worth showing for a file of this family, in the order of INDICATORS. */
export function indicatorsFor(/** @type {{ id: string, word: string, count: number }[]} */ hits, /** @type {string} */ family) {
  const by = new Map(hits.map((h) => [h.id, h]));
  return INDICATORS.filter((i) => by.has(i.id) && (!i.only || i.only.includes(family))).map((i) => ({ ...by.get(i.id) }));
}

/** The indicators by what they are about, in the order of the page: the report says one plain line per group
 *  ("It mentions where browsers keep saved passwords"), with the words found under it. */
export const GROUPS = [
  { id: 'browser', ids: ['login-data', 'browser-key', 'cookies', 'web-data', 'firefox', 'browser-folders'] },
  { id: 'discord', ids: ['discord-token'] },
  { id: 'telegram', ids: ['telegram-session'] },
  { id: 'games', ids: ['roblox-cookie', 'steam-session', 'minecraft'] },
  { id: 'wallets', ids: ['wallets', 'wallet-extensions'] },
  { id: 'send-out', ids: ['discord-webhook', 'telegram-bot'] },
  { id: 'defender', ids: ['defender-off'] },
  { id: 'downloads', ids: ['downloads'] },
  { id: 'hidden-run', ids: ['hidden-run'] },
];

/** Addresses where stolen data goes: only their host is ever shown, defanged ("discord[.]com") so it can't be clicked. */
const ADDRESSES = ['discord-webhook', 'telegram-bot'];
export const defang = (/** @type {string} */ host) => host.replace(/\./g, '[.]');

/** How an indicator's found word is shown: an address as its defanged host, anything else as it is. */
export const shownWord = (/** @type {{ id: string, word: string }} */ hit) => (ADDRESSES.includes(hit.id) ? defang(hit.word.split('/')[0]) : hit.word);

/** The indicator hits (indicatorsFor) put into their groups, empty groups left out. */
export function groupsOf(/** @type {{ id: string, word: string, count: number }[]} */ hits) {
  return GROUPS.map((g) => ({ id: g.id, items: hits.filter((h) => g.ids.includes(h.id)).map((h) => ({ id: h.id, word: shownWord(h), count: h.count })) })).filter((g) => g.items.length);
}
