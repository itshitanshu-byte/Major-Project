const ALLOWED_TAGS = new Set([
  "div", "p", "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "strong", "b", "em", "i", "u",
  "br", "hr", "span", "code", "pre", "blockquote"
]);

const ALLOWED_ATTRS = new Set(["class"]);

export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeHtml(dirtyHtml) {
  if (typeof dirtyHtml !== "string" || !dirtyHtml.trim()) return "";

  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return escapeHtml(dirtyHtml);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(dirtyHtml, "text/html");

  const cleanNode = (node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === 1) {
        const tag = child.tagName.toLowerCase();
        // Drop dangerous container tags completely
        if (["script", "style", "iframe", "object", "embed", "svg", "math", "link", "meta"].includes(tag)) {
          child.remove();
          continue;
        }
        if (!ALLOWED_TAGS.has(tag)) {
          // Replace disallowed tag with its text/safe children
          cleanNode(child);
          while (child.firstChild) {
            node.insertBefore(child.firstChild, child);
          }
          child.remove();
          continue;
        }
        // Strip disallowed attributes (prevents onerror, onclick, style injection, javascript: hrefs)
        for (const attr of Array.from(child.attributes)) {
          if (!ALLOWED_ATTRS.has(attr.name.toLowerCase())) {
            child.removeAttribute(attr.name);
          }
        }
        cleanNode(child);
      } else if (child.nodeType === 8) {
        // Remove HTML comments
        child.remove();
      }
    }
  };

  cleanNode(doc.body);
  return doc.body.innerHTML;
}
