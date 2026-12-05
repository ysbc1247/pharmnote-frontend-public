export interface RapidTapState {
  count: number
  firstTapAt: number
}

export const EMPTY_RAPID_TAP_STATE: RapidTapState = {
  count: 0,
  firstTapAt: 0,
}

export function registerRapidTap(
  state: RapidTapState,
  tappedAt: number,
  requiredTapCount = 3,
  windowMs = 800,
) {
  const withinWindow = state.count > 0 && tappedAt - state.firstTapAt <= windowMs
  const count = withinWindow ? state.count + 1 : 1
  const firstTapAt = withinWindow ? state.firstTapAt : tappedAt
  const activated = count >= requiredTapCount

  return {
    activated,
    state: activated ? EMPTY_RAPID_TAP_STATE : { count, firstTapAt },
  }
}
