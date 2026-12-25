export interface GameHelpFaq {
  q: string;
  a: string;
}

export interface GameHelpEntry {
  id: string;
  aliases: string[];
  overview: {
    what: string;
    objective: string;
    howItWorks: string;
  };
  howToPlay: string[];
  rulesAndScoring: {
    rules: string[];
    scoring: string[];
    winning: string;
    mechanics: string[];
  };
  multiplayer: {
    modes: string;
    inviteJoin: string;
    roomFlow: string;
    syncType: string;
  };
  tips: string[];
  faqs: GameHelpFaq[];
}

export const GAME_HELP_ENTRIES: GameHelpEntry[] = [
  {
    id: "imposter",
    aliases: ["imposter"],
    overview: {
      what: "Imposter is a social deduction word party game where everyone shares a secret word except the hidden imposter(s).",
      objective: "Crew players try to identify and vote out the imposter; the imposter tries to blend in or guess the secret word if caught.",
      howItWorks: "Each round deals a secret word to the crew and either nothing or a category hint to the imposter. Players take turns giving subtle clues, discuss, and vote.",
    },
    howToPlay: [
      "Create or join a room with at least 3 players, then let the host configure categories, clue style, and imposter count before clicking Start.",
      "Check your role card: crew players see the secret word, while the imposter sees their imposter badge (and a category hint if enabled).",
      "On your turn, submit a clue matching the chosen clue style (one word or short phrase) before the clue timer expires.",
      "After all clue passes finish, discuss who sounded suspicious, cast your vote, and resolve the round.",
    ],
    rulesAndScoring: {
      rules: [
        "Requires 3–12 players in the room.",
        "Crew players may not say the exact secret word as their clue.",
        "Duplicate clues can be allowed or blocked depending on the host's setting.",
      ],
      scoring: [
        "Crew wins the round when they vote out the imposter and the imposter fails to guess the secret word.",
        "Imposter wins the round if they survive the vote or correctly guess the secret word after being caught.",
      ],
      winning: "After the configured number of rounds, the players with the highest match wins / points finish on top.",
      mechanics: [
        "Clue Timer (0s, 15s, 30s, or 45s) keeps turns moving.",
        "Discussion Timer (0–300s) can either auto-open voting or let the host open voting manually.",
      ],
    },
    multiplayer: {
      modes: "3–12 players (multiplayer only).",
      inviteJoin: "Share the 5-character room code or invite link from the lobby so friends can join on phone or PC.",
      roomFlow: "Host controls categories, number of imposters, clue passes, and round count from the room lobby.",
      syncType: "Turn-based clue phase with real-time synchronized discussion, typing indicators, and simultaneous voting.",
    },
    tips: [
      "As crew, give clues that are specific enough for insiders to recognize, but vague enough that the imposter can't copy the word.",
      "As the imposter, listen closely to the first two clues before locking in a safe, broad association.",
      "Watch who hesitates or gives overly generic words like 'good' or 'nice'.",
      "If caught as the imposter, review every crew clue mentally before making your final word guess.",
    ],
    faqs: [
      { q: "What is the minimum number of players?", a: "Imposter requires at least 3 players and supports up to 12 players." },
      { q: "What happens if Discussion Timer is set to 0s?", a: "The game skips the countdown and lets the host open voting whenever the group is ready." },
      { q: "Can there be more than one imposter?", a: "Yes, the host can adjust the imposter count in the lobby settings." },
      { q: "What happens if the imposter is voted out?", a: "The imposter gets a final chance to guess the secret word; if they guess right, they steal the win." },
    ],
  },
  {
    id: "word-chain",
    aliases: ["word chain", "wordchain"],
    overview: {
      what: "Word Chain is a fast-paced multiplayer word-linking game played under a ticking turn clock.",
      objective: "Submit valid English words that follow the active letter rule before your timer runs out.",
      howItWorks: "Players take turns entering words. Each word must start with the required letter (usually the last letter of the previous word) and cannot be reused.",
    },
    howToPlay: [
      "Join a room with 2–12 players and let the host pick the mode (Classic, Elimination, Mixed Elimination, Chosen Letter, or Banned Letters).",
      "Watch the active prompt showing the required starting letter, minimum word length, and any banned letters.",
      "Type and submit a valid word before your turn timer hits zero.",
      "Play passes to the next active player until the round or match ends.",
    ],
    rulesAndScoring: {
      rules: [
        "Words must start with the required letter and meet the minimum length.",
        "Previously used words in the match are rejected.",
        "Banned-letter modes disallow words containing the displayed forbidden letters.",
      ],
      scoring: [
        "Valid submissions keep you alive and earn points based on word length and speed.",
        "Running out of time costs a life (or eliminates you if you have 1 life).",
      ],
      winning: "In Elimination modes, the last player standing wins; in Classic, the highest scorer after all rounds wins.",
      mechanics: [
        "Optional Timer Decay reduces the turn timer every few rounds to raise the pressure.",
        "Live Typing Preview lets the table watch letters as the active player types.",
      ],
    },
    multiplayer: {
      modes: "2–12 players (multiplayer only).",
      inviteJoin: "Share the 5-character room code or direct invite URL to fill the table.",
      roomFlow: "Host configures mode, starting turn timer, timer decay, lives, and minimum word length.",
      syncType: "Turn-based with real-time synchronized timers and optional live typing preview.",
    },
    tips: [
      "Keep common endings like -E, -S, -T, and -N in mind so you always have fast follow-ups.",
      "Avoid ending a word on X, Q, or Z unless you want to trap the next player.",
      "Watch the banned-letter banner in Mixed/Banned modes before you start typing.",
      "In Timer Decay games, build a mental buffer of short 3–4 letter words for late rounds.",
    ],
    faqs: [
      { q: "Can I reuse a word someone already played?", a: "No, duplicate words are automatically blocked for the match." },
      { q: "What is Timer Decay?", a: "When enabled, the turn timer shrinks by a set number of seconds every few rounds." },
      { q: "Can I play Word Chain solo?", a: "Word Chain requires at least 2 players." },
      { q: "What does Gen-Z mode allow?", a: "When enabled by the host, modern slang and internet words in the dictionary are accepted." },
    ],
  },
  {
    id: "stopwatch",
    aliases: ["stopwatch", "stopwatch challenge"],
    overview: {
      what: "Stopwatch Challenge is a precision timing game where the clock disappears while running.",
      objective: "Start the stopwatch and stop it as close as possible to the hidden target time.",
      howItWorks: "Every round gives a target duration (or rule). Once you start the timer, the display hides after a brief moment so you must count internally.",
    },
    howToPlay: [
      "Host selects one of 9 modes (Target, Guess the Time, Free-form, Exact Time, Ladder, Bullseye, Don't Go Over, Knockout, or Relay) and play style.",
      "Press Start to begin your attempt while counting the seconds in your head.",
      "Press Stop when you believe you've reached the target time.",
      "Once all players finish (or turns complete), the precision arc reveals everyone's exact time and error.",
    ],
    rulesAndScoring: {
      rules: [
        "Simultaneous mode lets everyone stop at once; Turn-by-Turn runs one player at a time.",
        "In Don't Go Over, exceeding the target results in a bust.",
        "In Exact Time, you must land within the selected tolerance (Dead-on, Tight, Normal, or Forgiving).",
      ],
      scoring: [
        "Standard Target/Bullseye rounds rank players by smallest absolute error from the target.",
        "Exact Time awards points for each hit within tolerance toward the goal.",
      ],
      winning: "Highest total score or lowest cumulative error across the configured rounds wins the match.",
      mechanics: [
        "9 distinct game modes including Knockout elimination and Ladder escalating targets.",
        "Precision Arc breakdown visualizes early vs. late splits down to hundredths of a second.",
      ],
    },
    multiplayer: {
      modes: "1–12 players (supports Solo practice and 2–12 player rooms).",
      inviteJoin: "Share the 5-character room code or link to compete with friends.",
      roomFlow: "Host chooses mode, play style (Simultaneous or Turn-by-Turn), round count, and target ranges.",
      syncType: "Real-time synchronized rounds (Simultaneous or Turn-by-Turn).",
    },
    tips: [
      "Use a steady rhythmic count like '1-Mississippi, 2-Mississippi' or tap your foot to keep tempo.",
      "Watch your personal best (PB) delta at the top to calibrate whether you tend to rush or drag.",
      "In Don't Go Over, aim slightly early rather than risking a bust.",
      "Turn-by-Turn mode is great for watching friends sweat on the precision arc.",
    ],
    faqs: [
      { q: "Why does the timer hide while running?", a: "That's the core challenge—you have to rely on your internal sense of time." },
      { q: "Can I play Stopwatch Challenge alone?", a: "Yes, solo play works in any room to practice your personal best." },
      { q: "What is the difference between Simultaneous and Turn-by-Turn?", a: "Simultaneous lets everyone attempt at the same time; Turn-by-Turn spotlights one player per turn." },
      { q: "How accurate is the clock?", a: "Splits are measured to hundredths of a second (0.01s)." },
    ],
  },
  {
    id: "trivia-blitz",
    aliases: ["trivia blitz", "trivia"],
    overview: {
      what: "Trivia Blitz is a fast-paced quiz game covering World, India, and Picture Quiz categories.",
      objective: "Answer multiple-choice questions accurately and quickly to rack up streak and speed bonuses.",
      howItWorks: "Each question opens with a brief 2-second category intro, then all players race the clock to pick and lock in one of four options.",
    },
    howToPlay: [
      "Host selects trivia categories, question count, time per question, and optional lifelines.",
      "Wait through the 2-second category intro, then select option A–D (or press keys 1–4).",
      "Click Lock Answer (or double-tap / press Enter) to submit early for speed bonus points.",
      "Review the reveal and leaderboard after each question.",
    ],
    rulesAndScoring: {
      rules: [
        "Each question has 4 shuffled options (A–D).",
        "Timeouts or wrong answers reset your active streak.",
        "Optional lifelines (50:50, Hints, Double or Nothing, Skip) apply when enabled by the host.",
      ],
      scoring: [
        "Correct answers earn 100 base points plus up to +50 speed bonus.",
        "Consecutive correct answers add Streak Bonuses (+20 / +40 / +60).",
        "Double or Nothing gives 2× points if correct, or -100 points if wrong.",
      ],
      winning: "Player with the highest total score after all questions wins.",
      mechanics: [
        "50:50 removes two incorrect options once per match.",
        "Hints cost 30 points when revealed.",
      ],
    },
    multiplayer: {
      modes: "1–12 players (Solo or Multiplayer).",
      inviteJoin: "Invite friends with the 5-character room code or link.",
      roomFlow: "Host picks categories (World & India), question count, timer (5–30s), and lifelines.",
      syncType: "Real-time simultaneous rounds for all players.",
    },
    tips: [
      "Lock in your answer immediately if you're sure—speed bonuses add up to +50 per question.",
      "Save Double or Nothing for categories you're confident in to avoid the -100 penalty.",
      "Use keyboard shortcuts 1–4 and Enter on desktop for the fastest lock-in.",
      "Protect your streak even if you aren't the fastest—streak bonuses reward consistency.",
    ],
    faqs: [
      { q: "How do I lock in an answer?", a: "Tap an option and click Lock Answer, double-tap the option, or press 1–4 then Enter." },
      { q: "What happens if I use a Hint?", a: "Revealing a hint deducts 30 points from that question's potential score." },
      { q: "What is the default timer per question?", a: "20 seconds per question (adjustable by the host from 5s to 30s)." },
      { q: "Does Picture Quiz work on mobile?", a: "Yes, image clues scale cleanly to mobile and desktop screens." },
    ],
  },
  {
    id: "guess-the-logo",
    aliases: ["guess the logo", "guess logo", "logos"],
    overview: {
      what: "Guess the Logo challenges players to recognize global and Indian brand logos as visual distortion clears up.",
      objective: "Identify each obscured brand logo as early as possible for maximum points.",
      howItWorks: "Logos start blurred, pixelated, zoomed in, or spotlight-masked and gradually sharpen over the round timer.",
    },
    howToPlay: [
      "Host chooses Multiple Choice or Typed mode, obscuring style, round count, and timer.",
      "Inspect the obscured logo as it slowly sharpens.",
      "In Multiple Choice, tap one of 4 same-category brands (or keys 1–4). In Typed mode, type the brand name (up to 3 attempts).",
      "Optionally spend points on hints (Category, Word Pattern, First Letter, or Clear 1 Step) if you're stuck.",
    ],
    rulesAndScoring: {
      rules: [
        "Typed mode allows up to 3 guesses per logo.",
        "Multiple Choice locks your selection immediately.",
      ],
      scoring: [
        "Base score is max(20, 100 - hint penalties) plus up to +50 speed bonus for answering early.",
        "Hint costs: Category (-15), Word Pattern (-15), First Letter (-25), Clear 1 Step (-25).",
      ],
      winning: "Highest cumulative score across all rounds wins.",
      mechanics: [
        "Four obscuring styles: Blur, Pixelate, Zoom, and Spotlight (or Mixed).",
        "Covers both global and Indian brand categories.",
      ],
    },
    multiplayer: {
      modes: "1–12 players (Solo or Multiplayer).",
      inviteJoin: "Share the room code or invite link from the lobby.",
      roomFlow: "Host configures categories, answer style, obscuring style, rounds, and timer.",
      syncType: "Real-time simultaneous rounds.",
    },
    tips: [
      "Look at brand colors and silhouette shapes first—they're often recognizable even under heavy blur.",
      "In Typed mode, avoid wasting all 3 attempts before the first clarity step reveals.",
      "If you only need a nudge, Category (-15) is cheaper than First Letter (-25).",
      "In Multiple Choice, eliminate brands whose color palette doesn't match.",
    ],
    faqs: [
      { q: "How many guesses do I get in Typed mode?", a: "Up to 3 attempts per logo." },
      { q: "Do hints reduce my score?", a: "Yes, each hint deducts 15 or 25 points, down to a minimum base score of 20." },
      { q: "Are Indian brands included?", a: "Yes, both global and Indian brand categories are included." },
      { q: "Why does the logo keep changing?", a: "It progressively un-blurs/zooms out across the timer so everyone can see it clearly by the end." },
    ],
  },
  {
    id: "emoji-decoder",
    aliases: ["emoji decoder", "emoji"],
    overview: {
      what: "Emoji Decoder is a puzzle game where players translate emoji sequences into movies, songs, idioms, places, and food.",
      objective: "Crack the phrase behind the emojis faster than everyone else.",
      howItWorks: "Each round displays an emoji clue, category badge, and blank word pattern. Players have unlimited guesses until the timer ends.",
    },
    howToPlay: [
      "Read the emoji sequence, category tag, and letter-count pattern (e.g. _ _ _ · _ _ _ _).",
      "Type your guess into the input box and submit—you get unlimited attempts.",
      "Close guesses flash 'So close!' so you know you're on the right track.",
      "Use optional hints if needed, and race for the first-solver bonus.",
    ],
    rulesAndScoring: {
      rules: [
        "Unlimited guesses are allowed before the round timer expires.",
        "Available in Typed or Multiple Choice answer modes depending on host settings.",
      ],
      scoring: [
        "Faster solves earn higher speed-weighted points.",
        "The first player to solve each puzzle earns a +25 first-solver bonus.",
        "Hints reduce your round score: First Letters (-30%) or Emoji Meaning (-20%).",
      ],
      winning: "Highest total score after all rounds wins.",
      mechanics: [
        "Close-match detection ('So close!') helps catch minor typos or near-misses.",
        "Includes Bollywood, Hollywood, Music, Idioms, Places, and Food categories.",
      ],
    },
    multiplayer: {
      modes: "1–12 players (Solo or Multiplayer).",
      inviteJoin: "Invite friends with the 5-character room code or link.",
      roomFlow: "Host picks categories, difficulty ramp, answer mode, round count, and time per puzzle.",
      syncType: "Real-time simultaneous guessing.",
    },
    tips: [
      "Check the word pattern length first—it immediately rules out titles with the wrong number of words.",
      "Say the emoji names out loud literally if a movie or idiom isn't clicking.",
      "Use the Emoji Meaning hint (-20%) before First Letters (-30%) if only one symbol is confusing you.",
      "When you see 'So close!', check spelling or singular/plural endings.",
    ],
    faqs: [
      { q: "Is there a limit on wrong guesses?", a: "No, in Typed mode you have unlimited guesses before the timer runs out." },
      { q: "What does 'So close!' mean?", a: "Your guess is very similar to the answer—double-check spelling or word order." },
      { q: "What is the first-solver bonus?", a: "The first player to solve the puzzle each round receives +25 bonus points." },
      { q: "Can I turn off hints?", a: "Yes, the host can disable hints in the lobby settings." },
    ],
  },
  {
    id: "flag-frenzy",
    aliases: ["flag frenzy", "flags"],
    overview: {
      what: "Flag Frenzy is a high-speed world flags quiz that tests recognition and lookalike accuracy.",
      objective: "Identify each national flag before time runs out while building a streak multiplier.",
      howItWorks: "Each round displays a 4:3 national flag. Answer correctly in a row to climb from ×1 up to a ×3 streak multiplier.",
    },
    howToPlay: [
      "Look at the displayed national flag as soon as the round starts.",
      "On Easy, Medium, and Hard tiers, tap one of 4 country names (or press keys 1–4) to lock in immediately.",
      "On Expert rounds, type the country name (common aliases like USA, UK, UAE are accepted).",
      "Keep your streak alive across rounds to maximize your multiplier.",
    ],
    rulesAndScoring: {
      rules: [
        "Wrong answers or timeouts reset your streak back to 0.",
        "Hard mode mixes deliberate lookalike flags (such as Chad vs. Romania or Monaco vs. Indonesia).",
      ],
      scoring: [
        "100 × streak multiplier (×1 for 1–2, ×1.5 for 3–4, ×2 for 5–9, ×3 for 10+).",
        "Plus up to +20 speed bonus for fast answers.",
      ],
      winning: "Highest total score after all flags wins.",
      mechanics: [
        "Supports Ramp (Easy → Expert) or fixed difficulty tiers.",
        "Accepts standard country aliases in Expert typed mode.",
      ],
    },
    multiplayer: {
      modes: "1–12 players (Solo or Multiplayer).",
      inviteJoin: "Share the 5-character room code or invite link.",
      roomFlow: "Host picks level, flag count (5–30), and timer settings.",
      syncType: "Real-time simultaneous rounds.",
    },
    tips: [
      "In Hard mode, check subtle shade differences and aspect/emblem details before tapping.",
      "Never guess blindly on a high streak—losing a ×3 multiplier costs more than a slightly slower answer.",
      "In Expert mode, short aliases like UK, USA, and UAE save valuable typing seconds.",
      "Use keys 1–4 on desktop for instant selection.",
    ],
    faqs: [
      { q: "What happens if I get one flag wrong?", a: "Your streak resets to 0, but you keep your earned points and continue playing." },
      { q: "Are aliases accepted in Expert mode?", a: "Yes, common abbreviations and aliases like USA, UK, and UAE are accepted." },
      { q: "What is the max streak multiplier?", a: "×3 once you reach 10 or more consecutive correct answers." },
      { q: "How long is the default timer?", a: "20 seconds per flag by default, or tier-based if the host enables Tier Default Timers." },
    ],
  },
  {
    id: "spot-the-difference",
    aliases: ["spot the difference", "spot"],
    overview: {
      what: "Spot the Difference is a visual observation puzzle with side-by-side illustrated and photo scenes.",
      objective: "Find every hidden object change between the Original and Changed scenes before time runs out.",
      howItWorks: "Compare the two images carefully and tap directly on any difference on either image to mark it found.",
    },
    howToPlay: [
      "Host chooses Co-op (Shared Board) or Race (Competitive), difficulty, picture style, rounds, and timer.",
      "Compare the Original scene (left) with the Changed scene (right) for missing, added, moved, resized, flipped, or recolored objects.",
      "Tap directly on a difference on either picture. Toggle 2× Zoom on phones or tight areas.",
      "Find all differences in the scene to advance to the next round.",
    ],
    rulesAndScoring: {
      rules: [
        "Co-op shares one board and timer: wrong taps deduct 5 seconds and hints deduct 10 seconds.",
        "Race awards points independently: wrong taps deduct 25 points and trigger a 2-second lockout.",
      ],
      scoring: [
        "Race mode awards +100 base points plus a speed bonus to the first player to spot each difference.",
        "Co-op mode tracks team completion time and remaining seconds.",
      ],
      winning: "In Race, highest score wins; in Co-op, clear all rounds before the timer expires.",
      mechanics: [
        "2× Zoom toggle helps inspect small details on mobile screens.",
        "Supports 50 curated picture puzzles, 5 classic hand-crafted scenes, or procedural vector scenes.",
      ],
    },
    multiplayer: {
      modes: "1–12 players (Solo, Co-op, or Competitive Race).",
      inviteJoin: "Share the 5-character room code or invite URL.",
      roomFlow: "Host picks Co-op vs. Race, difficulty, picture pack, rounds, and timer.",
      syncType: "Real-time synchronized discoveries and timers.",
    },
    tips: [
      "Scan systematically in a grid (top-left to bottom-right) instead of jumping randomly.",
      "Check backgrounds, shadows, and small table items—those are common spots for subtle edits.",
      "Avoid spam-tapping: wrong taps cost 5s in Co-op or 25 pts + a 2s lockout in Race.",
      "Use 2× Zoom on mobile when checking dense scenes.",
    ],
    faqs: [
      { q: "Can I tap on either image?", a: "Yes, tapping the spot on either the left or right image counts." },
      { q: "What is the penalty for a wrong tap?", a: "In Co-op it deducts 5s from the timer; in Race it deducts 25 points and locks you out for 2 seconds." },
      { q: "How does Co-op differ from Race?", a: "Co-op shares one board with your team; Race rewards whoever spots each difference first." },
      { q: "Can I play alone?", a: "Yes, Spot the Difference supports 1–12 players." },
    ],
  },
  {
    id: "higher-or-lower",
    aliases: ["higher or lower", "higherlower"],
    overview: {
      what: "Higher or Lower is a real-world stat comparison game across countries, movies, sports, and landmarks.",
      objective: "Guess whether Item B's hidden stat is higher or lower than Item A's shown value.",
      howItWorks: "Item A shows its factual number while Item B's stat is hidden. Lock in Higher or Lower before the timer runs out.",
    },
    howToPlay: [
      "Host selects Mode (Survival, Score Attack, or Solo Endless), data sets, difficulty, and timer.",
      "Compare Item A's visible stat with Item B.",
      "Tap Higher or Lower once to select, then tap again (or Lock In) to submit immediately.",
      "Watch the stat reveal and advance to the next comparison.",
    ],
    rulesAndScoring: {
      rules: [
        "Survival: everyone plays the same sequence; one wrong guess or timeout eliminates you.",
        "Score Attack: fixed number of rounds with no elimination.",
        "Solo Endless: single-player streak run tracking your local personal best.",
      ],
      scoring: [
        "Score Attack awards streak multipliers (×1 for 1–2, ×1.5 for 3–4, ×2 for 5+) plus speed bonuses.",
        "Survival ranks players by survival order and streak.",
      ],
      winning: "Last survivor wins in Survival; highest score wins in Score Attack.",
      mechanics: [
        "Normal difficulty ensures ≥3% gap between stats; Hard includes tighter matchups.",
        "Multiple curated data sets can be mixed together.",
      ],
    },
    multiplayer: {
      modes: "1–12 players (Survival, Score Attack, and Solo Endless).",
      inviteJoin: "Invite friends via the 5-character room code or link.",
      roomFlow: "Host picks mode, data sets, pairing difficulty, and timer per guess.",
      syncType: "Real-time simultaneous rounds.",
    },
    tips: [
      "Pay close attention to the unit shown on Item A (population, USD box office, meters, etc.).",
      "Double-tap Higher/Lower to lock in fast during Score Attack for extra speed bonus.",
      "In Survival, use the full timer when facing a close matchup.",
      "Mix multiple data sets in the lobby for variety.",
    ],
    faqs: [
      { q: "What happens if I time out in Survival?", a: "A timeout counts as an elimination in Survival mode." },
      { q: "What is the difference between Normal and Hard pairing?", a: "Normal guarantees at least a 3% gap between Item A and B; Hard allows closer matchups." },
      { q: "Does Solo Endless save my best streak?", a: "Yes, your personal best is saved locally on your device." },
      { q: "How long do I have per guess?", a: "20 seconds by default (adjustable by the host from 5s to 30s)." },
    ],
  },
  {
    id: "business-cities",
    aliases: ["business", "business cities"],
    overview: {
      what: "Business is a fast real-estate board game with Indian Cities (40-tile) and Bankroll (28-tile) modes.",
      objective: "Buy properties, build houses and hotels, win auctions, and finish with the highest net worth or bankrupt rivals.",
      howItWorks: "Players roll a die, move around the board, buy unowned cities and hubs, collect rent, draw Kismat/Community Chest cards, and trade.",
    },
    howToPlay: [
      "Host picks Rules Mode (Indian Cities or Bankroll), net worth goal, max rounds, turn timer, and optional AI bots.",
      "On your turn, click Roll Dice (rolling a 6 grants an extra roll!).",
      "When you land on an unowned city or hub, choose to Buy or let it go to Auction.",
      "Manage your portfolio: build houses evenly on full color sets, mortgage if short on cash, or propose auctions/trades.",
    ],
    rulesAndScoring: {
      rules: [
        "Passing or landing on Start pays +$200 salary.",
        "Owning all cities in a color block doubles base rent and unlocks even building (1–4 houses, then a Hotel for ×18 rent).",
        "Falling below -$500 cash or $0 net worth causes bankruptcy.",
      ],
      scoring: [
        "Net worth equals cash plus property and building values.",
        "Trading/Auctions grant a +$100 bonus to both participants.",
      ],
      winning: "Reach the net worth goal first, be the last solvent player, or lead in net worth when max rounds end.",
      mechanics: [
        "Rolling a 6 gives a bonus roll.",
        "Drawing ? lands on combined Chance / Kismat & Community Chest cards.",
      ],
    },
    multiplayer: {
      modes: "1–4 players (supports solo vs. AI bots or 2–4 player online rooms).",
      inviteJoin: "Share the 5-character room code or invite URL to play with friends.",
      roomFlow: "Host configures board mode, net worth goal, round limit, bot fill, and turn timer.",
      syncType: "Turn-based with synchronized board state, live auctions, and turn timers.",
    },
    tips: [
      "Prioritize completing a full color set early—double rent and houses are how you win.",
      "Keep at least $200–$300 cash reserve so an unlucky rent or tax tile doesn't force a mortgage.",
      "Use Auctions to pick up missing color-block pieces for less than face value.",
      "Build evenly across a color group up to 3 houses for the best rent-to-cost ratio.",
    ],
    faqs: [
      { q: "Can I play Business alone against bots?", a: "Yes, 1-player rooms automatically fill with AI bots when enabled." },
      { q: "How do I build a Hotel?", a: "Own every city in a color set and build 4 houses evenly on each before upgrading to a Hotel." },
      { q: "What happens if I roll a 6?", a: "You get another roll on the same turn." },
      { q: "How does bankruptcy work?", a: "Dropping below -$500 cash or $0 net worth eliminates you from the match." },
    ],
  },
  {
    id: "dots-and-boxes",
    aliases: ["dots & boxes", "dots and boxes", "dotsboxes"],
    overview: {
      what: "Dots & Boxes is a classic turn-based grid strategy game for 2–8 players.",
      objective: "Connect adjacent dots to close the 4th side of boxes and capture more boxes than your opponents.",
      howItWorks: "Players take turns claiming horizontal or vertical edges. Completing any box scores it in your color and awards an immediate extra turn.",
    },
    howToPlay: [
      "Host picks max players (2–8), board size (4×4 up to 9×9), starting player order, and turn timer.",
      "On your turn, tap any dashed gap between two adjacent dots to draw a line.",
      "If your line closes 1 or 2 boxes, you capture them and immediately get another turn.",
      "Play continues until every box on the grid is claimed.",
    ],
    rulesAndScoring: {
      rules: [
        "Only unclaimed horizontal or vertical edges between adjacent dots can be drawn.",
        "Closing at least one box grants an extra turn.",
        "If a turn timer expires, an available edge is auto-played.",
      ],
      scoring: [
        "Each captured box awards +1 point.",
        "Drawing the 4th side of two adjacent boxes at once captures both (+2 points).",
      ],
      winning: "Player with the most captured boxes when the grid is full wins (ties are shared).",
      mechanics: [
        "Supports 4×4, 5×5, 6×6, 7×7, 8×8, and 9×9 grids.",
        "Optional turn timer (default 20s) keeps larger rooms moving.",
      ],
    },
    multiplayer: {
      modes: "2–8 players (multiplayer only).",
      inviteJoin: "Share the 5-character room code or invite link from the lobby.",
      roomFlow: "Host sets board size, player cap, starting order, spectator access, and turn timer.",
      syncType: "Turn-based with instant real-time edge & box updates.",
    },
    tips: [
      "Avoid drawing the 3rd side of a box unless forced—it hands the capture to the next player.",
      "Look for long chains of 2-sided boxes late in the game to sweep multiple captures in one turn.",
      "In 3+ player games, force opponents to open chains while keeping your own safe edges.",
      "Use smaller grids (4×4 / 5×5) for quick 2-player duels and 7×7+ for big lobbies.",
    ],
    faqs: [
      { q: "Do I get an extra turn if I close a box?", a: "Yes, closing 1 or 2 boxes immediately gives you another turn." },
      { q: "How many players can join?", a: "2 to 8 players, plus optional spectators." },
      { q: "What happens if I run out of time?", a: "When a turn timer is active, the server plays a valid edge when time expires." },
      { q: "Can a match end in a tie?", a: "Yes, if two or more players finish with the same highest box count, the win is shared." },
    ],
  },
  {
    id: "carrom",
    aliases: ["carrom"],
    overview: {
      what: "Carrom is a physics-based tabletop strike-and-pocket board game for 1–4 players.",
      objective: "Pocket all 9 of your assigned coins (White or Black) and successfully cover the red Queen.",
      howItWorks: "Position your striker along your baseline, pull back like a slingshot to aim with the bounce preview, and release to shoot.",
    },
    howToPlay: [
      "In solo 1P mode, choose AI difficulty and coin color (White or Black) in the lobby; in 2–4P rooms, players take seats around the board.",
      "On your turn, slide the striker along your bottom baseline to line up your shot.",
      "Drag back on the striker to set angle and power using the dotted aim preview, then release to strike.",
      "Keep shooting as long as you pocket your own coin without fouling.",
    ],
    rulesAndScoring: {
      rules: [
        "Pocket your own coins to retain your turn.",
        "Pocket the red Queen (+3) and cover it by pocketing one of your own coins on the same shot or immediately after.",
        "Pocketing the striker is a foul: your turn ends and a penalty coin is returned to the center.",
      ],
      scoring: [
        "Own coin pocketed: +1 point.",
        "Red Queen covered: +3 bonus points.",
      ],
      winning: "First player/team to pocket all 9 of their coins (with the Queen covered or already claimed) wins the board.",
      mechanics: [
        "Realistic 2D physics with cushion rebounds and friction.",
        "Pause / Game Controls menu available anytime without leaving the match.",
      ],
    },
    multiplayer: {
      modes: "1–4 players (Solo vs. AI bot, 1v1, or 2–4 player online).",
      inviteJoin: "Share the 5-character room code or invite link so friends can join the board.",
      roomFlow: "Host sets 1P bot difficulty and human coin color in the lobby before starting.",
      syncType: "Turn-based with smooth real-time shot and piece synchronization.",
    },
    tips: [
      "Use slight baseline adjustments instead of extreme angles for cleaner straight-in pockets.",
      "Keep shot power controlled when going for rebound cuts so the striker doesn't scratch into a pocket.",
      "Only go for the red Queen when you have an easy follow-up own coin lined up to cover it.",
      "Use gentle touch shots near the pockets to clear crowded coins safely.",
    ],
    faqs: [
      { q: "How do I aim and shoot?", a: "Slide the striker along your baseline, then drag back from the striker and release." },
      { q: "How do I claim the red Queen?", a: "Pocket the Queen and pocket one of your own coins on the same shot (or next shot) to cover it for +3 points." },
      { q: "What happens if I pocket the striker?", a: "It's a foul—your turn ends and a penalty coin is returned to the board." },
      { q: "Can I play Carrom solo?", a: "Yes, 1-player rooms let you play against an Easy, Medium, or Hard AI bot." },
    ],
  },
];

export function getGameHelp(gameName: string, gameId?: string): GameHelpEntry | null {
  const idNorm = (gameId ?? "").trim().toLowerCase();
  const nameNorm = gameName.trim().toLowerCase();
  return (
    GAME_HELP_ENTRIES.find(
      (entry) =>
        (idNorm && entry.id === idNorm) ||
        entry.aliases.some((alias) => nameNorm === alias || nameNorm.includes(alias))
    ) ?? null
  );
}
