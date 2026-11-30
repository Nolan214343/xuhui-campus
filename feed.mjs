const repository = 'Nolan214343/xuhui-campus';
const issuesUrl = `https://github.com/${repository}/issues`;
const api = `https://api.github.com/repos/${repository}/issues`;
const pageSize = 30;
const topicNames = ['日常', '学习', '兴趣', '活动'];
const dateFormat = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'medium', timeStyle: 'short'});
const byId = id => document.getElementById(id);
const posts = byId('posts');
const feedStatus = byId('feed-status');
const draft = byId('draft');
const composer = byId('composer');
const filters = byId('filters');
const filterButton = byId('toggle-filters');
const refreshButton = byId('refresh');
const loadMore = byId('load-more');
const commentsCache = new Map();
let entries = [];
let page = 1;
let hasMore = false;
let loading = false;
let loadError = '';
let lastRequest = 0;
let selectedTopic = '';
let query = '';
let sortMode = 'latest';

function node(tag, css, text) {
  const element = document.createElement(tag);
  if (css) element.className = css;
  if (text !== undefined) element.textContent = text;
  return element;
}

function externalLink(text, url) {
  const link = node('a', '', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function timestamp(value) {
  const date = new Date(value);
  const time = node('time');
  if (Number.isFinite(date.getTime())) {
    time.dateTime = date.toISOString();
    time.textContent = dateFormat.format(date);
  }
  return time;
}

function parseIssue(issue) {
  if (issue.pull_request || issue.state !== 'open' || !Number.isSafeInteger(issue.number)) return;
  const [type, topic, ...title] = String(issue.title).split('｜');
  if (type !== '动态' || !topicNames.includes(topic)) return;
  return {
    number: issue.number,
    headline: title.join('｜').trim(),
    body: String(issue.body ?? '').trim(),
    topic,
    author: issue.user?.login || 'GitHub 用户',
    avatar: issue.user?.avatar_url,
    createdAt: issue.created_at,
    likes: issue.reactions?.['+1'] ?? 0,
    comments: issue.comments ?? 0,
    locked: issue.locked === true,
  };
}

async function readGitHub(endpoint) {
  const response = await fetch(endpoint, {cache: 'no-store', signal: AbortSignal.timeout(12000)});
  if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
    throw new Error('GitHub 读取次数暂时用完了，稍后再试。');
  }
  if (!response.ok) throw new Error('GitHub 暂时无法读取，请稍后重试。');
  return {items: await response.json(), next: response.headers.get('link')?.includes('rel="next"')};
}

function showComments(post, details) {
  const feedback = details.querySelector('.comment-status');
  const list = details.querySelector('ul');
  list.replaceChildren();
  feedback.textContent = '正在读取评论…';

  let request = commentsCache.get(post.number);
  if (!request) {
    request = readGitHub(`${api}/${post.number}/comments?per_page=30&page=1`);
    commentsCache.set(post.number, request);
  }
  request.then(({items}) => {
    feedback.textContent = items.length === 0 ? '还没有评论。' : post.comments > items.length ? `显示前 ${items.length} 条评论。` : '';
    for (const comment of items) {
      const row = node('li', 'comment');
      row.append(node('strong', '', comment.user?.login || 'GitHub 用户'), timestamp(comment.created_at), node('p', '', String(comment.body ?? '').slice(0, 4000)));
      list.append(row);
    }
  }).catch(() => {
    if (commentsCache.get(post.number) === request) commentsCache.delete(post.number);
    feedback.textContent = '评论暂时无法读取，可以重新展开或前往 GitHub 查看。';
  });
}

function profilePicture(post) {
  if (typeof post.avatar !== 'string' || !post.avatar.startsWith('https://avatars.githubusercontent.com/')) {
    return node('span', 'avatar', Array.from(post.author)[0]);
  }
  const image = node('img', 'avatar');
  image.src = post.avatar;
  image.alt = '';
  image.loading = 'lazy';
  image.width = 40;
  image.height = 40;
  return image;
}

function postCard(post) {
  const url = `${issuesUrl}/${post.number}`;
  const card = node('article', 'post');
  const header = node('header', 'post-head');
  const byline = node('div', 'byline');
  byline.append(node('strong', '', post.author), timestamp(post.createdAt));
  header.append(profilePicture(post), byline, node('span', 'tag', `# ${post.topic}`));

  const actions = node('div', 'post-actions');
  const comments = node('button', '', `评论 ${post.comments}`);
  comments.type = 'button';
  comments.setAttribute('aria-expanded', 'false');
  comments.setAttribute('aria-controls', `comments-${post.number}`);
  const discussion = node('section', 'comments');
  discussion.id = `comments-${post.number}`;
  discussion.hidden = true;
  const commentStatus = node('p', 'comment-status');
  commentStatus.setAttribute('role', 'status');
  discussion.append(commentStatus, node('ul', 'comments-list'), externalLink(post.locked ? '在 GitHub 查看讨论' : '去 GitHub 评论', url));
  comments.addEventListener('click', () => {
    discussion.hidden = !discussion.hidden;
    comments.setAttribute('aria-expanded', String(!discussion.hidden));
    if (!discussion.hidden) showComments(post, discussion);
  });
  const likes = externalLink(`赞 ${post.likes}`, url);
  likes.setAttribute('aria-label', `赞 ${post.likes}，在 GitHub 打开动态`);
  likes.title = '打开 GitHub 动态并选择赞同表情';
  actions.append(comments, likes);
  const body = post.body || post.headline;
  const excerpt = body.length > 2400 ? `${body.slice(0, 2400)}…` : body;
  card.append(header, node('p', 'post-content', excerpt), actions, discussion);
  return card;
}

function render() {
  const visible = entries.filter(post => {
    const searchable = `${post.author}\n${post.headline}\n${post.body}`.toLocaleLowerCase();
    return (!selectedTopic || post.topic === selectedTopic) && (!query || searchable.includes(query));
  });
  if (sortMode === 'hot') visible.sort((a, b) => (b.likes + b.comments) - (a.likes + a.comments) || b.number - a.number);
  posts.replaceChildren(...visible.map(postCard));
  loadMore.hidden = !hasMore;
  const noResults = selectedTopic || query ? '已加载的动态中没有匹配结果。' : '还没有动态，来发第一条吧。';
  feedStatus.textContent = loadError || (loading ? '正在读取动态…' : visible.length ? '' : noResults);
}

async function load(reset) {
  if (loading) return;
  loading = true;
  loadError = '';
  refreshButton.disabled = loadMore.disabled = true;
  lastRequest = Date.now();
  if (reset && !entries.length) render();
  try {
    const nextPage = reset ? 1 : page + 1;
    const options = new URLSearchParams({state: 'open', sort: 'created', direction: 'desc', per_page: pageSize, page: nextPage});
    const {items, next} = await readGitHub(`${api}?${options}`);
    const newEntries = items.map(parseIssue).filter(Boolean);
    if (reset) {
      entries = newEntries;
      commentsCache.clear();
    } else {
      const existing = new Set(entries.map(post => post.number));
      entries = entries.concat(newEntries.filter(post => !existing.has(post.number)));
    }
    page = nextPage;
    hasMore = next ?? (items.length >= pageSize);
  } catch (error) {
    loadError = error.name === 'Error' ? error.message : '读取动态超时或网络中断，点击刷新可重试。';
  } finally {
    loading = false;
    refreshButton.disabled = loadMore.disabled = false;
    render();
  }
}

function showFilters(open) {
  filters.hidden = !open;
  filterButton.setAttribute('aria-expanded', String(open));
  filterButton.textContent = query || selectedTopic || sortMode !== 'latest' ? '筛选中' : '筛选';
}

byId('open-composer').addEventListener('click', () => composer.showModal());
byId('close-composer').addEventListener('click', () => composer.close());
filterButton.addEventListener('click', () => showFilters(filters.hidden));
filters.addEventListener('submit', event => {
  event.preventDefault();
  query = byId('search').value.trim().toLocaleLowerCase();
  selectedTopic = byId('filter-topic').value;
  sortMode = byId('sort').value;
  showFilters(false);
  filterButton.focus();
  render();
});
filters.addEventListener('reset', () => {
  query = '';
  selectedTopic = '';
  sortMode = 'latest';
  showFilters(true);
  render();
});
draft.addEventListener('input', () => {
  byId('draft-count').value = `${draft.value.length}/280`;
  byId('compose-feedback').textContent = '内容将公开显示，请勿发布个人联系方式。';
});
byId('compose-form').addEventListener('submit', event => {
  event.preventDefault();
  const body = draft.value.trim();
  const topic = byId('post-topic').value;
  if (!body || body.length > 280 || !topicNames.includes(topic)) {
    byId('compose-feedback').textContent = '请输入 1 至 280 个字符并选择话题。';
    draft.focus();
    return;
  }
  const summary = Array.from(body.replace(/\s+/g, ' ')).slice(0, 32).join('');
  const url = new URL(`${issuesUrl}/new`);
  url.search = new URLSearchParams({title: `动态｜${topic}｜${summary}`, body});
  externalLink('发布草稿', url.href).click();
  byId('compose-feedback').textContent = '草稿已带到 GitHub。确认发布后，回到这里点「刷新」。';
});
refreshButton.addEventListener('click', () => load(true));
loadMore.addEventListener('click', () => load(false));
window.addEventListener('focus', () => {
  if (Date.now() - lastRequest > 20_000) load(true);
});
load(true);
