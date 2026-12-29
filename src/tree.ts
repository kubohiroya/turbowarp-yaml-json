import {map, nullValue, pair, type DataFragment} from './yaml-json.js';

export type DataKind = 'map' | 'sequence';

interface OpenNode {
  readonly kind: DataKind;
  /** The key that holds this node, when the node around it is a map. */
  readonly key: string | undefined;
  readonly children: DataFragment[];
}

/** Builds data from the order in which C-shaped blocks open and close, one tree for each script. */
export class DataTree {
  private readonly open: OpenNode[] = [];
  private failure: string | undefined;

  public get depth(): number {
    return this.open.length;
  }

  public openRoot(kind: DataKind): void {
    if (this.open.length > 0) throw new TypeError('Data cannot be built inside other data.');
    this.failure = undefined;
    this.open.push({kind, key: undefined, children: []});
  }

  public openEntry(key: string, kind: DataKind): void {
    this.require('map');
    this.open.push({kind, key, children: []});
  }

  public openItem(kind: DataKind): void {
    this.require('sequence');
    this.open.push({kind, key: undefined, children: []});
  }

  public setEntry(key: string, value: DataFragment): void {
    this.require('map').children.push(pair(key, value));
  }

  public addItem(value: DataFragment): void {
    this.require('sequence').children.push(value);
  }

  /** Data made of an input that failed must not look complete. The first failure is the cause. */
  public fail(error: string, kind: DataKind): void {
    this.require(kind);
    this.failure ??= error;
  }

  /** Close everything opened after `depth`. */
  public closeTo(depth: number): void {
    while (this.open.length > Math.max(depth, 1)) {
      const node = this.open.pop()!;
      const parent = this.open.at(-1)!;
      const value = settle(node);
      parent.children.push(node.key === undefined ? value : pair(node.key, value));
    }
  }

  /** Close the root, and return the data or what made it fail. */
  public closeRoot(): DataFragment | string {
    this.closeTo(1);
    const root = this.open.pop();
    return this.failure ?? (root ? settle(root) : nullValue());
  }

  private require(kind: DataKind): OpenNode {
    const node = this.open.at(-1);
    if (!node) throw new TypeError('This block must be inside a block that builds data.');
    if (node.kind !== kind) {
      throw new TypeError(
        kind === 'map'
          ? 'A key can only be set directly inside a map.'
          : 'An item can only be added directly inside a sequence.'
      );
    }
    return node;
  }
}

function settle({kind, children}: OpenNode): DataFragment {
  if (kind === 'map') return map({kind: 'concat', children});
  // A reporter block can return several items at once, or none.
  const items = children.flatMap((child) => (child.kind === 'concat' ? child.children : [child]));
  return {kind: 'sequence', items: items.filter((item) => item.kind !== 'empty')};
}
