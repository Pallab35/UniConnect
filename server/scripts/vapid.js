// Run once: `npm run vapid` (inside server/). Creates the keys Web Push needs
// and saves them in server/.env. Keep the same keys forever: new keys log every
// device out of notifications until it turns them on again.
const fs = require('fs');
const path = require('path');
const webpush = require('web-push');

const file = path.join(__dirname, '..', '.env');
const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
if (/^VAPID_PUBLIC_KEY=\S+/m.test(text)) {
  console.log('server/.env already has VAPID keys. Nothing changed.');
  process.exit(0);
}
const { publicKey, privateKey } = webpush.generateVAPIDKeys();
const lines = text.split(/\r?\n/).filter((l) => !/^VAPID_(PUBLIC|PRIVATE)_KEY=/.test(l));
while (lines.length && !lines[lines.length - 1]) lines.pop();
lines.push(`VAPID_PUBLIC_KEY=${publicKey}`, `VAPID_PRIVATE_KEY=${privateKey}`, '');
fs.writeFileSync(file, lines.join('\n'));
console.log('Saved new VAPID keys in server/.env');
console.log('Add the same two lines to your hosting (Render) environment variables:');
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
