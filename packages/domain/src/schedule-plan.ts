export interface LaneAssignment { lane: number; carId: string }
export interface ScheduleHeat { number: number; lanes: LaneAssignment[] }

/** The first schedule spaces successive appearances of a car across the field. */
function rotation(cars: readonly string[], lanes: readonly number[]): ScheduleHeat[] {
  if (!cars.length) return []
  const count = Math.max(cars.length, lanes.length)
  return Array.from({ length: count }, (_, index) => ({
    number: index + 1,
    lanes: lanes.flatMap((lane, position) => {
      const carId = cars[(index + Math.floor(position * count / lanes.length)) % count]
      return carId === undefined ? [] : [{ lane, carId }]
    }),
  }))
}

/** Schedule a bipartite graph of outstanding car/lane assignments. Its maximum degree
 * is both the fewest possible heats and the number of colors needed to color its edges. */
export function planRemaining(cars: readonly string[], lanes: readonly number[], frozen: readonly ScheduleHeat[]): ScheduleHeat[] {
  if (!frozen.length) return rotation(cars, lanes)
  const used = new Map<string, Set<number>>()
  for (const heat of frozen) for (const { lane, carId } of heat.lanes) {
    const assigned = used.get(carId) ?? new Set<number>()
    assigned.add(lane)
    used.set(carId, assigned)
  }
  const edges: { car: number; lane: number; heat: number }[] = []
  const degrees = Array<number>(cars.length + lanes.length).fill(0)
  let heatCount = 0
  for (const [i, carId] of cars.entries()) for (const [j, lane] of lanes.entries()) {
    if (used.get(carId)?.has(lane)) continue
    // Car and lane vertices occupy disjoint index ranges.
    const laneVertex = cars.length + j
    heatCount = Math.max(heatCount, ++degrees[i]!, ++degrees[laneVertex]!)
    edges.push({ car: i, lane: laneVertex, heat: -1 })
  }
  const at = degrees.map(() => new Map<number, typeof edges[number]>())
  function place(edge: typeof edges[number], heat: number) {
    edge.heat = heat
    at[edge.car]!.set(heat, edge)
    at[edge.lane]!.set(heat, edge)
  }
  for (const edge of edges) {
    const carHeats = at[edge.car]!
    const laneHeats = at[edge.lane]!
    let freeCar = -1
    let freeLane = -1
    for (let i = 0; i < heatCount; i++) {
      if (!carHeats.has(i) && !laneHeats.has(i)) { place(edge, i); break }
      if (!carHeats.has(i)) freeCar = i
      if (!laneHeats.has(i)) freeLane = i
    }
    if (edge.heat !== -1) continue
    // Swap the two colors on the alternating path from this car. The target
    // lane is missing freeLane, so it cannot be the opposite end of that path.
    const path: typeof edges = []
    let vertex = edge.car
    let color = freeLane
    let next = at[vertex]!.get(color)
    while (next) {
      path.push(next)
      vertex = vertex === next.car ? next.lane : next.car
      color = color === freeLane ? freeCar : freeLane
      next = at[vertex]!.get(color)
    }
    for (const item of path) { at[item.car]!.delete(item.heat); at[item.lane]!.delete(item.heat) }
    for (const item of path) place(item, item.heat === freeCar ? freeLane : freeCar)
    place(edge, freeLane)
  }
  const start = frozen[frozen.length - 1]!.number + 1
  const result: ScheduleHeat[] = Array.from({ length: heatCount }, (_, i) => ({ number: start + i, lanes: [] }))
  for (const edge of edges) result[edge.heat]!.lanes.push({ lane: lanes[edge.lane - cars.length]!, carId: cars[edge.car]! })
  for (const heat of result) heat.lanes.sort((a, b) => a.lane - b.lane)
  return result
}
