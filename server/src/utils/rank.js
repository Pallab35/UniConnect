// Feed ranking: recency + who you follow + how well a post matches your interests + popularity.
// Works without AI; Gemini topic tags (post.topics) just make the interest match sharper.
const HALF_LIFE_HOURS = 18;
const norm = (s) => String(s || '').toLowerCase().trim();
const related = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a)));

// What the user cares about: their profile interests/skills, plus topics of posts they liked.
const interestProfile = (user, likedPosts) => ({
  own: [...new Set([...(user.interests || []), ...(user.skills || [])].map(norm).filter((x) => x.length >= 2))],
  learned: [...new Set(likedPosts.flatMap((p) => p.topics || []).map(norm).filter(Boolean))]
});

const scorePost = (p, ctx) => {
  const src = p.repostOf && typeof p.repostOf === 'object' ? p.repostOf : p;
  const authorId = String((p.author && p.author._id) || p.author);
  const ageH = Math.max(0, (ctx.now - new Date(p.createdAt)) / 36e5);
  let score = 3 * Math.pow(0.5, ageH / HALF_LIFE_HOURS);

  const mine = authorId === ctx.meId;
  const followed = ctx.following.has(authorId);
  if (mine) score += 1.5;
  else if (followed) score += 2.5;

  const topics = (src.topics || []).map(norm);
  const text = norm(src.text);
  const ownHits = ctx.profile.own.filter((i) => topics.some((t) => related(t, i)) || (i.length >= 3 && text.includes(i))).length;
  const learnedHits = ctx.profile.learned.filter((l) => topics.some((t) => related(t, l))).length;
  score += 1.5 * Math.min(ownHits, 3) + 0.75 * Math.min(learnedHits, 3);

  const engagement = (src.likes || []).length + 2 * (src.repostedBy || []).length;
  score += 0.6 * Math.log1p(engagement);

  let why = '';
  if (!mine && !followed) why = ownHits + learnedHits > 0 ? 'Suggested · matches your interests' : engagement >= 3 ? 'Suggested · popular on campus' : 'Suggested';
  return { score, why };
};

const rank = (posts, user, likedPosts, limit = 50) => {
  const ctx = {
    now: Date.now(),
    meId: String(user._id),
    following: new Set((user.following || []).map(String)),
    profile: interestProfile(user, likedPosts)
  };
  return posts
    .map((p) => ({ p, ...scorePost(p, ctx) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
};

module.exports = { rank, scorePost, interestProfile, related };
