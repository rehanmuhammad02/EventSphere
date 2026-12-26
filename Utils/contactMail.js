const pick = (...keys) => {
  for (const k of keys) if (process.env[k]) return process.env[k];
  return '';
};

async function sendContactReply(to, name, topic, original, reply) {
  const user = pick('EMAIL_USER', 'MAIL_USER', 'GMAIL_USER', 'SMTP_USER');
  const pass = pick('EMAIL_PASS', 'MAIL_PASS', 'GMAIL_APP_PASSWORD', 'SMTP_PASS');
  if (!user || !pass) return false;
  let nodemailer;
  try { nodemailer = require('nodemailer'); } catch (e) { return false; }
  const host = pick('SMTP_HOST');
  const transport = host
    ? nodemailer.createTransport({ host, port: Number(pick('SMTP_PORT') || 587), secure: pick('SMTP_PORT') === '465', auth: { user, pass } })
    : nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
  await transport.sendMail({
    from: '"EventSphere Support" <' + (pick('EMAIL_FROM', 'MAIL_FROM') || user) + '>',
    to,
    subject: 'Re: ' + (topic || 'Your message to EventSphere'),
    text: 'Hi ' + name + ',\n\n' + reply + '\n\n---\nYour message:\n' + original,
    html: '<p>Hi ' + esc(name) + ',</p><p>' + esc(reply) + '</p><hr><p style="color:#6b7280"><b>Your message:</b><br>' + esc(original) + '</p>'
  });
  return true;
}

module.exports = { sendContactReply };