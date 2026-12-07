import { headPositionPenalty, requiresHeadReference } from './lsr-head.js'

const storageKey = 'glas-lsr-demo-v1'
const sampleCount = 20
const maxScore = 0.42
const scoreMargin = 0.075

export function readSignExamples(storage, references = {}) {
  try {
    const stored = JSON.parse(storage.getItem(storageKey) || '{}')
    return Object.fromEntries(Object.entries(stored ?? {})
      .filter(([label, samples]) => label.trim() && label.length <= 60 && Array.isArray(samples))
      .map(([label, samples]) => {
        const existing = new Set((Object.hasOwn(references, label) ? references[label] : [])
          .map((sample) => JSON.stringify(sample)))
        const personal = samples.filter((sample) =>
        Array.isArray(sample) && sample.length === sampleCount &&
        [44, 88].includes(sample[0]?.length) && sample.every((frame) =>
          Array.isArray(frame) && frame.length === sample[0].length && frame.every(Number.isFinite),
        ),
        ).filter((sample) => !existing.has(JSON.stringify(sample))).slice(-6)
        return [label, personal]
      }))
  } catch {
    return {}
  }
}

export function saveSignExamples(storage, examples) {
  try {
    storage.setItem(storageKey, JSON.stringify(examples))
    return true
  } catch {
    return false
  }
}

export function sampleHands(landmarks, handedness, aspectRatio) {
  return landmarks.map((hand, index) => {
    const wrist = hand[0]
    const palm = hand[9]
    const scale = Math.max(0.02, Math.hypot((palm.x - wrist.x) * aspectRatio, palm.y - wrist.y))
    const coordinates = hand.slice(1).flatMap((point) => [
      (point.x - wrist.x) * aspectRatio / scale,
      (point.y - wrist.y) / scale,
    ])
    return {
      side: handedness?.[index]?.[0]?.categoryName ?? '',
      x: wrist.x * aspectRatio, y: wrist.y, scale, coordinates,
    }
  }).sort((a, b) => a.side.localeCompare(b.side) || a.x - b.x)
}

export function prepareSignExample(samples) {
  if (samples.length < 5) return null
  const twoHandFrames = samples.filter((hands) => hands.length === 2).length
  const handCount = twoHandFrames >= samples.length * 0.5 ? 2 : 1
  const usable = samples.filter((hands) => hands.length === handCount)
  if (usable.length < 5) return null
  const start = usable[0]
  return Array.from({ length: sampleCount }, (_, index) => {
    const sample = usable[Math.round(index * (usable.length - 1) / (sampleCount - 1))]
    return sample.flatMap((hand, side) => {
      const origin = start[side]
      return [
        ...hand.coordinates,
        (hand.x - origin.x) / origin.scale, (hand.y - origin.y) / origin.scale,
        (hand.x - start[0].x) / start[0].scale, (hand.y - start[0].y) / start[0].scale,
      ]
    })
  })
}

const handDimensions = 44
const dominantHandCache = new WeakMap()

function dominantHandOnly(sequence) {
  if (sequence[0].length !== 2 * handDimensions) return null
  if (dominantHandCache.has(sequence)) return dominantHandCache.get(sequence)
  const initial = sequence[0]
  const movement = [0, handDimensions].map((offset) => sequence.reduce((sum, frame) => {
    const wrist = Math.hypot(frame[offset + 40], frame[offset + 41])
    let shape = 0
    for (let i = 0; i < 40; i += 1) shape += Math.abs(frame[offset + i] - initial[offset + i])
    return sum + wrist + shape / 20
  }, 0) / sequence.length)
  const active = movement[0] >= movement[1] ? 0 : 1
  const idle = movement[1 - active]
  const offset = active * handDimensions
  const projection = idle <= 0.6 && idle < movement[active] * 0.5
    ? sequence.map((frame) => [
      ...frame.slice(offset, offset + 42), frame[offset + 40], frame[offset + 41],
    ])
    : null
  dominantHandCache.set(sequence, projection)
  return projection
}

function mirrorHands(hands) {
  return hands.slice().reverse().map((hand) => ({
    ...hand,
    x: -hand.x,
    coordinates: hand.coordinates.map((value, index) => index % 2 === 0 ? -value : value),
  }))
}

function sequenceDistance(input, example) {
  if (input[0].length !== example[0].length) return Infinity
  let previous = new Float64Array(sampleCount + 1).fill(Infinity)
  previous[0] = 0
  for (let i = 1; i <= sampleCount; i += 1) {
    const row = new Float64Array(sampleCount + 1).fill(Infinity)
    const frame = input[i - 1]
    for (let j = Math.max(1, i - 4); j <= Math.min(sampleCount, i + 4); j += 1) {
      const reference = example[j - 1]
      let distance = 0
      for (let k = 0; k < frame.length; k += 1) {
        const weight = k % handDimensions >= 40 ? 3 : 1
        distance += weight * Math.abs(frame[k] - reference[k])
      }
      row[j] = distance / frame.length + Math.min(previous[j], row[j - 1], previous[j - 1])
    }
    previous = row
  }
  return previous[sampleCount] / sampleCount
}

function bestMatchingSign(candidates, examples, allowIdleHand = false, headContext) {
  const scores = Object.entries(examples).filter(([, samples]) => samples.length >= 2)
    .map(([label, samples]) => {
      const positions = headContext && Object.hasOwn(headContext.references, label) ? headContext.references[label] : []
      const headPenalty = headContext?.head
        ? headPositionPenalty(headContext.head, positions)
        : headContext && requiresHeadReference(positions) ? Infinity : 0
      let score = Infinity
      if (headPenalty === Infinity) return { label, score }
      for (const { input, penalty } of candidates) {
        for (const example of samples) {
          if (input[0].length === example[0].length) {
            score = Math.min(score, sequenceDistance(input, example) + penalty)
          } else if (allowIdleHand) {
            const activeInput = input[0].length === handDimensions ? input : dominantHandOnly(input)
            const activeExample = example[0].length === handDimensions ? example : dominantHandOnly(example)
            if (activeInput && activeExample) {
              score = Math.min(score, sequenceDistance(activeInput, activeExample) + penalty + 0.09)
            }
          }
        }
      }
      return { label, score: score + headPenalty }
    }).sort((a, b) => a.score - b.score)
  const [best, next] = scores
  const missingHead = headContext && !headContext.head
  const cutoff = missingHead ? 0.32 : maxScore
  const margin = missingHead ? 0.1 : scoreMargin
  if (!best || best.score > cutoff || (next && next.score - best.score < margin)) return null
  return best.label
}

export function recognizeSign(input, examples) {
  return input ? bestMatchingSign([{ input, penalty: 0 }], examples) : null
}

export function recognizeCameraSign(samples, fullInput, examples, headContext) {
  if (!fullInput) return null
  const direct = bestMatchingSign([{ input: fullInput, penalty: 0 }], examples, false, headContext)
  if (direct) return direct

  // Camera capture can include the approach and withdrawal of the hands.
  const trim = samples.length >= 10 ? Math.floor(samples.length * 0.2) : 0
  const windows = [samples]
  if (trim > 0) windows.push(samples.slice(trim), samples.slice(0, -trim), samples.slice(trim, -trim))
  // A sign can occupy only the middle of the recording when the hands enter early.
  if (samples.length >= 18) {
    const edge = Math.floor(samples.length * 0.3)
    windows.push(samples.slice(edge, -edge))
  }
  const candidates = [{ input: fullInput, penalty: 0 }]
  for (const [index, window] of windows.entries()) {
    if (index > 0) {
      const trimmed = prepareSignExample(window)
      if (trimmed) candidates.push({ input: trimmed, penalty: 0.025 })
    }
    const mirrored = prepareSignExample(window.map(mirrorHands))
    if (mirrored) candidates.push({ input: mirrored, penalty: index > 0 ? 0.065 : 0.04 })
  }
  return bestMatchingSign(candidates, examples, true, headContext)
}
