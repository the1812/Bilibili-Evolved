export const useWheelStep = (onStep: (direction: 1 | -1) => void) => {
  let lastWheelEvent = -Infinity
  let wheelTurned = false
  let wheelDistance = 0
  return (event: WheelEvent) => {
    if (Math.abs(event.deltaX) >= Math.abs(event.deltaY) || event.ctrlKey) {
      return
    }
    event.preventDefault()
    if (event.timeStamp - lastWheelEvent >= 150) {
      wheelDistance = 0
      wheelTurned = false
    }
    lastWheelEvent = event.timeStamp
    if (wheelTurned) {
      return
    }
    const threshold = [48, 3, 1][event.deltaMode]
    wheelDistance += event.deltaY / threshold
    if (Math.abs(wheelDistance) >= 1) {
      onStep(wheelDistance > 0 ? 1 : -1)
      wheelTurned = true
    }
  }
}
