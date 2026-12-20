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
  { id: 'steam-session', words: ['loginusers.vdf'] },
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
