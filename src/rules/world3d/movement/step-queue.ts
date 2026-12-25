/// Двійкова купа: першим виходить найменший ключ.
export class StepQueue<T> {
  private readonly items: T[] = [];
  private readonly keys: number[] = [];

  push(item: T, key: number) {
    let index = this.items.length;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.keys[parent] <= key) break;
      this.put(index, this.items[parent], this.keys[parent]);
      index = parent;
    }
    this.put(index, item, key);
  }

  pop(): T | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    const key = this.keys.pop();
    if (last === undefined || key === undefined || !this.items.length) return top;
    let index = 0;
    for (;;) {
      let child = index * 2 + 1;
      if (child >= this.items.length) break;
      if (child + 1 < this.items.length && this.keys[child + 1] < this.keys[child]) child += 1;
      if (this.keys[child] >= key) break;
      this.put(index, this.items[child], this.keys[child]);
      index = child;
    }
    this.put(index, last, key);
    return top;
  }

  private put(index: number, item: T, key: number) {
    this.items[index] = item;
    this.keys[index] = key;
  }
}
