// A stand-in for the parts of Devvit's Reddit client Crowd Line calls. It
// keeps posts, comments, flair and subscriptions in memory so the harness
// shell can show what the app would have done on Reddit.

export type HarnessUser = { id: string; username: string; moderator: boolean };

export type FakePost = {
  id: string;
  title: string;
  permalink: string;
  url: string;
  entry: string;
  postData: unknown;
  textFallback: string;
  authorName: string;
  createdAt: number;
};

export type FakeComment = {
  id: string;
  postId: string;
  parentId: string;
  body: string;
  authorName: string;
  stickied: boolean;
  distinguishedBy: string | null;
  createdAt: number;
};

export type RedditLog = {
  posts: FakePost[];
  comments: FakeComment[];
  flair: Record<string, string>;
  subscribers: string[];
};

export const APP_ACCOUNT = 'crowd-line';
export const SUBREDDIT = 'CrowdLine';

type Who = () => HarnessUser | null;

const slug = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40);

export const createFakeReddit = (who: Who) => {
  const log: RedditLog = { posts: [], comments: [], flair: {}, subscribers: [] };
  let seq = 0;
  const nextId = () => (++seq).toString(36).padStart(4, '0');

  const textOf = (opts: { text?: unknown }): string =>
    typeof opts.text === 'string' ? opts.text : '';

  const asComment = (comment: FakeComment) => ({
    ...comment,
    distinguish: async (makeSticky?: boolean): Promise<void> => {
      comment.distinguishedBy = 'moderator';
      comment.stickied = makeSticky === true;
    },
  });

  const reddit = {
    async submitCustomPost(opts: {
      title: string;
      entry?: string;
      postData?: unknown;
      textFallback?: { text?: unknown };
    }) {
      const short = nextId();
      const permalink = `/r/${SUBREDDIT}/comments/${short}/${slug(opts.title)}/`;
      const post: FakePost = {
        id: `t3_${short}`,
        title: opts.title,
        permalink,
        url: `https://www.reddit.com${permalink}`,
        entry: opts.entry ?? 'default',
        postData: opts.postData ?? null,
        textFallback: opts.textFallback ? textOf(opts.textFallback) : '',
        authorName: APP_ACCOUNT,
        createdAt: Date.now(),
      };
      log.posts.push(post);
      return post;
    },

    async submitComment(opts: { id: string; text?: string; runAs?: 'USER' | 'APP' }) {
      const parent = opts.id;
      const postId = parent.startsWith('t3_')
        ? parent
        : (log.comments.find((c) => c.id === parent)?.postId ?? parent);
      const user = who();
      if (opts.runAs === 'USER' && !user) throw new Error('runAs USER needs a logged-in user');
      const comment: FakeComment = {
        id: `t1_${nextId()}`,
        postId,
        parentId: parent,
        body: textOf(opts),
        authorName: opts.runAs === 'USER' && user ? user.username : APP_ACCOUNT,
        stickied: false,
        distinguishedBy: null,
        createdAt: Date.now(),
      };
      log.comments.push(comment);
      return asComment(comment);
    },

    async getCurrentUsername(): Promise<string | undefined> {
      return who()?.username;
    },

    async getCurrentUser() {
      const user = who();
      if (!user) return undefined;
      return {
        id: user.id,
        username: user.username,
        async getModPermissionsForSubreddit(name: string): Promise<string[]> {
          return name === SUBREDDIT && user.moderator ? ['all'] : [];
        },
      };
    },

    async getCurrentSubreddit() {
      return {
        name: SUBREDDIT,
        async getUserFlair(options?: { usernames?: string[] }) {
          const names = options?.usernames ?? Object.keys(log.flair);
          return {
            users: names.map((name) => ({ user: name, flairText: log.flair[name] ?? '' })),
          };
        },
      };
    },

    async setUserFlair(opts: { subredditName: string; username: string; text?: string }) {
      log.flair[opts.username] = opts.text ?? '';
    },

    async subscribeToCurrentSubreddit(): Promise<void> {
      const user = who();
      if (!user) throw new Error('Subscribing needs a logged-in user');
      if (!log.subscribers.includes(user.username)) log.subscribers.push(user.username);
    },

    async getPostById(id: string) {
      const post = log.posts.find((p) => p.id === id);
      if (!post) throw new Error(`No post ${id}`);
      return post;
    },
  };

  const reset = () => {
    log.posts = [];
    log.comments = [];
    log.flair = {};
    log.subscribers = [];
    seq = 0;
  };

  return { reddit, log, reset };
};
