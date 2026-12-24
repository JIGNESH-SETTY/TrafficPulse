import { changeAccount } from './api.js';

const find = (id) => document.getElementById(id);
const dialog = find('account-dialog');
const form = find('account-form');
const open = find('account-open');
const toggle = find('account-switch');
const submit = find('account-submit');
let action, username;
const channel = new BroadcastChannel('pulse-workspace');
function workspaceChanged() {
  dialog.close();
  window.dispatchEvent(new Event('workspacechanged'));
}
channel.onmessage = workspaceChanged;

export function showAccount(identity) {
  username = identity.username;
  open.textContent = username ? '@' + username : 'Sign in';
}

function prepare(next) {
  action = next;
  const signedIn = action === 'logout';
  const change = action === 'password';
  find('replacement-field').hidden = !change;
  form.elements.replacement.disabled = !change;
  const register = action === 'register';
  find('account-title').textContent = signedIn
    ? 'Live workspace'
    : register
      ? 'Create account'
      : 'Sign in';
  find('account-info').textContent = signedIn
    ? 'Signed in as @' + username + '. Signing out restores this browser’s guest history.'
    : 'Accounts keep live reports separate from guest history. Simulation data stays in this browser. Only one session per account is active at a time.';
  find('account-error').textContent = '';
  form.reset();
  find('account-fields').hidden = signedIn;
  form.elements.username.disabled = form.elements.password.disabled = signedIn;
  form.elements.password.autocomplete = register ? 'new-password' : 'current-password';
  toggle.hidden = false;
  toggle.textContent = register ? 'Sign in' : 'Create account';
  if (signedIn) toggle.textContent = 'Change password';
  if (change) {
    find('account-title').textContent = 'Change password';
    find('account-info').textContent = 'Enter your current password and choose a new one.';
    form.elements.username.value = username;
    toggle.textContent = 'Back';
    submit.textContent = 'Save password';
  }
  form.elements.username.readOnly = change;
  if (!change) submit.textContent = signedIn ? 'Sign out' : register ? 'Create account' : 'Sign in';
}
open.onclick = () => {
  prepare(username ? 'logout' : 'login');
  dialog.showModal();
  if (!username) form.elements.username.focus();
};
find('account-close').onclick = () => dialog.close();
dialog.onclose = () => form.reset();
toggle.onclick = () =>
  prepare(
    username
      ? action === 'logout'
        ? 'password'
        : 'logout'
      : action === 'register'
        ? 'login'
        : 'register'
  );
form.onsubmit = async (event) => {
  event.preventDefault();
  submit.disabled = toggle.disabled = true;
  try {
    await changeAccount(action, Object.fromEntries(new FormData(form)));
    channel.postMessage('changed');
    workspaceChanged();
  } catch (error) {
    find('account-error').textContent = error.message;
  } finally {
    submit.disabled = toggle.disabled = false;
  }
};
