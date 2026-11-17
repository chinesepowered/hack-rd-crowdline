// The demo video, scene by scene: what the stage caption says and what the
// narrator says. The narration describes the game; it never claims real
// players (every crowd in the video is test accounts playing in the harness).

export type Scene = {
  id: string;
  kicker: string;
  headline: string;
  body: string;
  narration: string;
};

export const SCENES: Scene[] = [
  {
    id: 's1-title',
    kicker: 'Crowd Line',
    headline: 'One question a day. Five things to rank.',
    body: 'You score by thinking like the crowd, not by being right.',
    narration:
      'This is Crowd Line. One question a day, five things to rank, and you score by thinking like the crowd, not by being right.',
  },
  {
    id: 's2-feed',
    kicker: 'In the feed',
    headline: 'A new line opens every day at 00:00 UTC.',
    body: 'The post shows the question, the five items, how many have played, and one button.',
    narration: 'It lives in a Reddit post, and a new one opens every day at midnight UTC. Today: pizza toppings, best to worst.',
  },
  {
    id: 's3-verdict',
    kicker: "Yesterday's verdict",
    headline: 'Each new post opens with the final word on yesterday.',
    body: "The crowd's final order, the most divisive pick, and how many played.",
    narration: "Each new post starts with yesterday's verdict: the final order, the most divisive pick, and how many played.",
  },
  {
    id: 's4-rank',
    kicker: 'Rank',
    headline: 'Drag, tap two to swap, or use the keyboard.',
    body: 'First-timers get one hint at a time. Then lock it in: one vote each.',
    narration:
      "Now it's your turn. Drag the toppings into your order, tap two to swap them, or use the keyboard. Then lock it in. One vote each.",
  },
  {
    id: 's5-reveal',
    kicker: 'The reveal',
    headline: "The crowd's order slides in beside yours.",
    body: 'Crowd Sync counts the pairs you ordered like the crowd. The bars show where each item landed.',
    narration:
      "Here's the reveal. The crowd's order slides in beside yours, and Crowd Sync counts the pairs you ordered like everyone else. The bars show where each topping landed, and your hottest take lights up. Pineapple, of course.",
  },
  {
    id: 's6-card',
    kicker: 'Your card',
    headline: 'Post it, argue about it, come back tomorrow.',
    body: 'Your score posts as a reply to the pinned comment, or top level when you add your own take.',
    narration:
      'Your card has your sync, where you stand today, and your streak. Post it as a comment to start the argument, or join the community for tomorrow.',
  },
  {
    id: 's7-community',
    kicker: 'Community prompts',
    headline: 'Players write the questions.',
    body: 'Moderators approve them from the subreddit menu, and the prompt runs with its author credited.',
    narration:
      "Players can write the questions too. Moderators approve them from the subreddit menu, and approved prompts run with the author's name on them.",
  },
  {
    id: 's8-close',
    kicker: 'Honest small crowds',
    headline: 'No vote is ever invented.',
    body: 'The first player of the day sets the line. Early crowds say how many have played.',
    narration:
      'Small crowds stay honest. No vote is ever invented, and the first player of the day sets the line. Crowd Line. See you tomorrow.',
  },
];
