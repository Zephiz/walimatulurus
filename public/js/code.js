// The password for "Make this the default" and "Reset to default". Only its mark is kept here, so that the app can check it without internet too.
const MARK = '5b83bc94b5ee52ce39e909465b19d9ebff614c3094970649c99eae55e97b94aa';
export async function isCode(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`walimatulurus default ${text.trim()}`));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('') === MARK;
}
