export function randomId(length = 8) {
  const characters = "0123456789abcdef";
  let result = "";

  for (let i = 0; i < length; i++) {
    const randomIndex = Math.floor(Math.random() * characters.length);
    result += characters[randomIndex];
  }

  return result;
}

// A batch shares one reservation set across all groups, rules and worker
// chunks. Generate random values in blocks only when a new ID is needed.
export function createIdAllocator({
  reserved = new Set<string>(),
  generate,
  isSaved,
}: {
  reserved?: Set<string>;
  generate?: () => string;
  isSaved?: (id: string) => boolean;
} = {}) {
  let random: Uint32Array<ArrayBuffer> | undefined;
  let offset = 0;
  function nextId() {
    if (!random || offset === random.length) {
      random ??= new Uint32Array(4096);
      crypto.getRandomValues(random);
      offset = 0;
    }
    return random[offset++].toString(16).padStart(8, "0");
  }
  return (candidate?: string) => {
    let id = candidate;
    while (!id || reserved.has(id) || isSaved?.(id)) id = generate ? generate() : nextId();
    reserved.add(id);
    return id;
  };
}
