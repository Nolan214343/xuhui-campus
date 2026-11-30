import {joinRoom} from './assets/vendor/trystero-0.27.0.mjs';

const appId = 'nolan214343.github.io/xuhui-campus/chat';
const messageLimit = 500;
const messageHistoryLimit = 120;
const nicknameLimit = 16;
const invitePattern = /^[a-f0-9]{32}$/i;
const keyboardHint = '回车发送，Shift + 回车换行';
const clock = new Intl.DateTimeFormat('zh-CN', {hour: '2-digit', minute: '2-digit'});
const element = id => document.getElementById(id);

const lobby = element('lobby');
const lobbyForm = element('lobby-form');
const nickname = element('nickname');
const inviteInput = element('invite');
const lobbyFeedback = element('lobby-feedback');
const roomPanel = element('chat-room');
const leaveButton = element('leave-room');
const copyButton = element('copy-invite');
const inviteLink = element('invite-link');
const inviteDetails = element('invite-details');
const copyFeedback = element('copy-feedback');
const status = element('connection-status');
const emptyChat = element('empty-chat');
const emptyTitle = element('empty-title');
const emptyDescription = element('empty-description');
const chatScroll = element('chat-scroll');
const messages = element('messages');
const messageForm = element('message-form');
const messageInput = element('message');
const sendButton = element('send-message');
const messageFeedback = element('message-feedback');
let currentSession;

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function readInvite(input) {
  const value = input.trim();
  if (invitePattern.test(value)) return value.toLowerCase();
  if (!value.includes('#')) return '';
  const code = new URLSearchParams(value.slice(value.indexOf('#') + 1)).get('room');
  return code && invitePattern.test(code) ? code.toLowerCase() : '';
}

function changeInvite(code) {
  const url = new URL(location.href);
  url.hash = code ? `room=${code}` : '';
  history.replaceState(null, '', url);
  return url.href;
}

function prefillInvite() {
  const code = readInvite(location.hash);
  inviteInput.value = code;
  lobbyFeedback.textContent = code ? '邀请已填好，输入昵称后加入。' : '';
}

function activeUsers(session) {
  return Object.keys(session.room.getUsers());
}

function updateConnection(session) {
  if (currentSession !== session) return;
  const connected = activeUsers(session).length;
  const waiting = !connected && !session.issue;
  status.textContent = connected ? `已连接 · ${connected + 1} 人在线` : session.issue || '等待同学连接';
  status.dataset.connected = String(connected > 0);
  sendButton.disabled = !connected || session.sending;
  emptyTitle.textContent = connected ? '开始聊天吧' : waiting ? '等同学进来' : '同学尚未连上';
  emptyDescription.textContent = connected ? '发一条消息，和同学打个招呼。' : '复制邀请链接，发给要一起聊天的同学。';
}

function appendMessage(name, text, mine) {
  const keepAtBottom = mine || chatScroll.scrollHeight - chatScroll.scrollTop - chatScroll.clientHeight < 80;
  const row = document.createElement('li');
  row.className = mine ? 'message mine' : 'message';
  const meta = document.createElement('p');
  meta.className = 'message-meta';
  const author = document.createElement('strong');
  author.textContent = mine ? `${name}（你）` : name;
  const time = document.createElement('time');
  const receivedAt = new Date();
  time.dateTime = receivedAt.toISOString();
  time.textContent = clock.format(receivedAt);
  const body = document.createElement('p');
  body.className = 'message-text';
  body.textContent = text;
  meta.append(author, time);
  row.append(meta, body);
  emptyChat.hidden = true;
  messages.append(row);
  if (messages.childElementCount > messageHistoryLimit) messages.firstElementChild.remove();
  if (keepAtBottom) chatScroll.scrollTop = chatScroll.scrollHeight;
}

lobbyForm.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing || !(event.target instanceof HTMLInputElement)) return;
  if (!inviteInput.value.trim()) return;
  event.preventDefault();
  lobbyForm.requestSubmit(lobbyForm.querySelector('button[value="join"]'));
});

lobbyForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (currentSession) return;
  const name = nickname.value.trim();
  if (!name || name.length > nicknameLimit) {
    lobbyFeedback.textContent = '请输入 1 至 16 个字符的昵称。';
    nickname.focus();
    return;
  }
  if (!isSecureContext || !globalThis.crypto?.subtle || !globalThis.RTCPeerConnection) {
    lobbyFeedback.textContent = '请通过 HTTPS 链接，用支持 WebRTC 的新版本浏览器打开。';
    return;
  }
  const joining = event.submitter?.value === 'join';
  const code = joining ? readInvite(inviteInput.value) : hex(crypto.getRandomValues(new Uint8Array(16)));
  if (!code) {
    lobbyFeedback.textContent = '邀请码无效，请重新复制同学发来的链接。';
    inviteInput.focus();
    return;
  }

  const lobbyButtons = [...lobbyForm.querySelectorAll('button')];
  lobbyButtons.forEach(button => { button.disabled = true; });
  lobbyFeedback.textContent = '正在打开房间…';
  let room;
  try {
    // 邀请码只保存在 URL 片段中；用独立的摘要作为房间标识。
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`xuhui-chat-v1:${code}`));
    const roomId = hex(new Uint8Array(digest));
    room = joinRoom({
      appId,
      password: code,
      identity: 'none',
      maxUsers: 12,
      maxReceiveBytes: 16 * 1024,
      relayConfig: {warnOnRelayFailure: false},
    }, roomId);
    const chat = room.makeAction('text-chat');
    const session = {room, chat, name, sending: false, issue: ''};
    currentSession = session;
    chat.onReceive(({byteLength}) => byteLength <= 4096);
    chat.onMessage(data => {
      if (currentSession !== session || !data || typeof data.name !== 'string' || typeof data.text !== 'string') return;
      const author = data.name.trim();
      const text = data.text.trim();
      if (author && text && author.length <= nicknameLimit && text.length <= messageLimit) appendMessage(author, text, false);
    });
    room.onUserJoin(() => {
      session.issue = '';
      updateConnection(session);
    });
    room.onUserLeave(() => updateConnection(session));
    room.onError(error => {
      const issues = {
        'room-full': '房间人数已满',
        'relay-failed': '连接服务暂时不可用',
        'peer-connect-failed': '当前网络暂时无法连接同学',
      };
      session.issue = issues[error.code] || '连接暂未建立';
      updateConnection(session);
    });
    await room.getSelf();

    inviteLink.value = changeInvite(code);
    element('room-reference').textContent = `房间 ${roomId.slice(0, 6).toUpperCase()}`;
    element('room-name').textContent = name;
    lobby.hidden = true;
    roomPanel.hidden = false;
    leaveButton.hidden = false;
    updateConnection(session);
    element('room-title').focus();
  } catch {
    currentSession = undefined;
    if (room) await room.leave().catch(() => {});
    lobbyFeedback.textContent = '打开房间失败，请重试。';
  } finally {
    lobbyButtons.forEach(button => { button.disabled = false; });
  }
});

copyButton.addEventListener('click', async () => {
  const session = currentSession;
  try {
    await navigator.clipboard.writeText(inviteLink.value);
    if (currentSession === session) copyFeedback.textContent = '邀请链接已复制。';
  } catch {
    if (currentSession !== session) return;
    inviteDetails.open = true;
    inviteLink.focus();
    inviteLink.select();
    copyFeedback.textContent = '链接已选中，可以手动复制。';
  }
});

messageInput.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  if (!sendButton.disabled) messageForm.requestSubmit();
});

messageForm.addEventListener('submit', async event => {
  event.preventDefault();
  const session = currentSession;
  const draft = messageInput.value;
  const text = draft.trim();
  if (!session || session.sending || !text || text.length > messageLimit) return;
  const targets = activeUsers(session);
  if (!targets.length) return;

  session.sending = true;
  updateConnection(session);
  try {
    await session.chat.send({name: session.name, text}, {target: targets, timeoutMs: 5000});
    if (currentSession !== session) return;
    appendMessage(session.name, text, true);
    if (messageInput.value === draft) messageInput.value = '';
    messageFeedback.textContent = keyboardHint;
  } catch {
    if (currentSession === session) messageFeedback.textContent = '发送未完成，草稿已保留，可以重试。';
  } finally {
    session.sending = false;
    updateConnection(session);
  }
});

leaveButton.addEventListener('click', async () => {
  const session = currentSession;
  if (!session) return;
  leaveButton.disabled = true;
  currentSession = undefined;
  try {
    await session.room.leave();
  } finally {
    changeInvite('');
    messages.replaceChildren();
    emptyChat.hidden = false;
    messageForm.reset();
    messageFeedback.textContent = keyboardHint;
    copyFeedback.textContent = '';
    inviteDetails.open = false;
    prefillInvite();
    roomPanel.hidden = true;
    leaveButton.hidden = true;
    leaveButton.disabled = false;
    lobby.hidden = false;
    nickname.focus();
  }
});

window.addEventListener('hashchange', () => {
  if (!currentSession) prefillInvite();
});
prefillInvite();
