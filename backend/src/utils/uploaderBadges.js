export const BADGE_DEFS = {
  FOUNDING_CONTRIBUTOR: {
    id: 'founding_contributor',
    icon: '🏆',
    label: 'Founding Contributor',
    description: 'Among the first contributors to help build Echo.',
  },
  EARLY_ECHO_MEMBER: {
    id: 'early_echo_member',
    icon: '⭐',
    label: 'Early Echo Member',
    description: 'Early community uploader contributing songs to Echo.',
  },
  COMMUNITY_BUILDER: {
    id: 'community_builder',
    icon: '🎵',
    label: 'Community Builder',
    description: 'Quality contributor with 5+ approved songs or high community impact.',
  },
}

/**
 * Computes community contributor score balancing approved quality uploads, saves,
 * plays, and clean metadata against deleted or duplicate uploads.
 */
export function computeContributorScore({
  approvedUploads = 0,
  correctMetadataUploads = 0,
  songsSaved = 0,
  songPlays = 0,
  deletedUploads = 0,
  duplicateUploads = 0,
} = {}) {
  const positive =
    approvedUploads * 20 +
    correctMetadataUploads * 10 +
    songsSaved * 15 +
    songPlays * 1
  const penalty = deletedUploads * 10 + duplicateUploads * 5
  return Math.max(0, Math.round(positive - penalty))
}

export function computeUploaderBadges({
  songsUploaded = 0,
  communityAdds = 0,
  contributorOrder = null,
  contributorScore = 0,
} = {}) {
  const badges = []
  if (songsUploaded <= 0) return badges

  if (contributorOrder !== null && contributorOrder > 0 && contributorOrder <= 10) {
    badges.push(BADGE_DEFS.FOUNDING_CONTRIBUTOR)
  }

  badges.push(BADGE_DEFS.EARLY_ECHO_MEMBER)

  if (songsUploaded >= 5 || communityAdds >= 10 || contributorScore >= 100) {
    badges.push(BADGE_DEFS.COMMUNITY_BUILDER)
  }

  return badges
}
