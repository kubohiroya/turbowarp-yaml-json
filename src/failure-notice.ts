/** One line per block and error, so a loop that keeps failing does not fill the screen. */
export interface FailureNotice {
  /** Returns whether the failure was new since the last clear. */
  show(key: string, text: string): boolean;
  clear(): void;
}

const MAX_LINES = 5;
const STACK = 'turbowarp-plus-failure-notices';

/** Extensions share this element by its ID, so that notices shown together do not cover each other. */
function noticeStack(document: Document): HTMLElement {
  const existing = document.getElementById(STACK);
  if (existing) return existing;
  const stack = document.createElement('div');
  stack.id = STACK;
  stack.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:10000;' +
    'display:flex;flex-direction:column;gap:8px;pointer-events:none';
  document.body.append(stack);
  return stack;
}

/**
 * A small notice over the editor. It holds plain text only, never takes the focus, and lets clicks
 * outside it through.
 */
export function createFailureNotice(
  document: Document, labels: {title: string; close: string}
): FailureNotice {
  const seen = new Set<string>();
  let root: HTMLElement | null = null;
  let list: HTMLElement | null = null;

  const hide = () => {
    root?.remove();
    root = list = null;
  };
  const open = (): HTMLElement => {
    root = document.createElement('div');
    root.setAttribute('role', 'status');
    root.dataset.yamlJsonFailures = '';
    root.style.cssText = 'position:relative;pointer-events:auto;box-sizing:border-box;' +
      'max-width:min(480px,calc(100vw - 32px));padding:10px 40px 10px 14px;border-radius:8px;' +
      'border:1px solid #d9822b;background:#fff8ee;color:#3d2a12;font:13px/1.5 sans-serif;' +
      'box-shadow:0 2px 10px rgba(0,0,0,.25);overflow-wrap:anywhere';
    const title = document.createElement('strong');
    title.textContent = labels.title;
    list = document.createElement('ul');
    list.style.cssText = 'margin:4px 0 0;padding-left:18px';
    const close = document.createElement('button');
    close.type = 'button';
    close.title = labels.close;
    close.setAttribute('aria-label', labels.close);
    close.style.cssText = 'position:absolute;top:6px;right:6px;width:28px;height:28px;padding:6px;border:0;' +
      'background:none;color:inherit;cursor:pointer';
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    const cross = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    cross.setAttribute('d', 'M3 3l10 10M13 3L3 13');
    cross.setAttribute('stroke', 'currentColor');
    cross.setAttribute('stroke-width', '2');
    cross.setAttribute('stroke-linecap', 'round');
    icon.append(cross);
    close.append(icon);
    close.addEventListener('click', hide);
    root.append(title, list, close);
    noticeStack(document).append(root);
    return list;
  };

  return {
    show(key, text) {
      if (seen.has(key)) return false;
      seen.add(key);
      const lines = list ?? open();
      const line = document.createElement('li');
      line.textContent = text;
      lines.append(line);
      while (lines.children.length > MAX_LINES) lines.firstElementChild?.remove();
      return true;
    },
    clear() {
      seen.clear();
      hide();
    }
  };
}
