export const BADGE_DEFS = {
  FOUNDING_UPLOADER: {
    id: 'founding_uploader',
    icon: '🥇',
    label: 'Founding Uploader',
    description: 'Among the first contributors to upload songs to Echo.',
  },
  EARLY_CONTRIBUTOR: {
    id: 'early_contributor',
    icon: '⭐',
    label: 'Early Contributor',
    description: 'Contributed songs to Echo during the founding era.',
  },
  COMMUNITY_BUILDER: {
    id: 'community_builder',
    icon: '🎵',
    label: 'Community Builder',
    description: 'Uploaded 5+ songs or helped 10+ listeners discover music.',
  },
}

export function computeUploaderBadges({ songsUploaded = 0, communityAdds = 0, contributorOrder = null } = {}) {
  const badges = []
  if (songsUploaded <= 0) return badges

  if (contributorOrder !== null && contributorOrder > 0 && contributorOrder <= 10) {
    badges.push(BADGE_DEFS.FOUNDING_UPLOADER)
  }

  badges.push(BADGE_DEFS.EARLY_CONTRIBUTOR)

  if (songsUploaded >= 5 || communityAdds >= 10) {
    badges.push(BADGE_DEFS.COMMUNITY_BUILDER)
  }

  return badges
}
