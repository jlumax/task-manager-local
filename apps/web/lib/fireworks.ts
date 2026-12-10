let triggerFn: (() => void) | null = null;

export function registerFireworksTrigger(fn: (() => void) | null) {
  triggerFn = fn;
}

export function triggerFireworks() {
  triggerFn?.();
}

export function createLaunchAllocator(width: number, count: number) {
  const inset = Math.min(48, width * .08);
  const lanes = Array.from({ length: count }, (_, index) => inset + index * (width - inset * 2) / (count - 1));
  return (preferredX: number): number => {
    let nearest = 0;
    for (let i = 1; i < lanes.length; i++) {
      if (Math.abs(lanes[i] - preferredX) < Math.abs(lanes[nearest] - preferredX)) nearest = i;
    }
    return lanes.splice(nearest, 1)[0];
  };
}
