export function measureHeadRelation(hands, face, aspect) {
  if (!face || face.length < 4 || !hands.length) return null
  const [eyeA, eyeB, , mouth] = face
  const scale = Math.hypot((eyeA.x - eyeB.x) * aspect, eyeA.y - eyeB.y)
  if (scale < 0.015) return null

  let closest = null
  for (const hand of hands) {
    const wrist = hand[0]
    for (const finger of hand.slice(1)) {
      const x = Math.abs((finger.x - mouth.x) * aspect / scale)
      const y = (finger.y - mouth.y) / scale
      const distance = Math.hypot(x, y)
      if (!closest || distance < closest[0]) {
        closest = [distance, y, Math.hypot((wrist.x - mouth.x) * aspect, wrist.y - mouth.y) / scale]
      }
    }
  }
  return closest
}

export function summarizeHeadRelation(samples) {
  if (samples.length < 5) return null
  const closest = samples.slice().sort((a, b) => a[0] - b[0])
    .slice(0, Math.max(3, Math.ceil(samples.length * 0.3)))
  return closest[0].map((_, index) =>
    closest.reduce((sum, frame) => sum + frame[index], 0) / closest.length,
  )
}

export function headPositionPenalty(input, references) {
  if (!references.length) return 0
  const [radius, vertical, wrist] = input
  let score = Infinity
  for (const [refRadius, refVertical, refWrist] of references) {
    if (Math.abs(radius - refRadius) > 1.15 || Math.abs(vertical - refVertical) > 1.35) continue
    const difference = Math.hypot(radius - refRadius, vertical - refVertical, (wrist - refWrist) * 0.4)
    score = Math.min(score, Math.max(0, difference - 0.3) * 0.12)
  }
  return score
}

export function requiresHeadReference(references) {
  // If every example passes by the mouth, hand shape alone is insufficient.
  return references.length > 0 && references.every(([distance]) => distance < 0.85)
}
