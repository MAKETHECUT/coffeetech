/**
 * In-article infinite gallery from CMS Gallery field (hidden list on template).
 * Replaces legacy rich-text embeds; mount point = H6 marker and/or existing embed.
 */
(function blogGalleryFromCmsModule() {
  const REV = 2;
  if (window.__blogGalleryFromCmsRev >= REV) return;
  window.__blogGalleryFromCmsRev = REV;

  const MIN_SLIDES = 2;
  const GALLERY_H6 = /case study\s*[—–-]\s*in-article gallery/i;
  const DEFAULT_ARIA = "Case study photo gallery";

  function parseGalleryJson(raw) {
    const text = String(raw || "").trim();
    if (!text) return [];
    try {
      const data = JSON.parse(text);
      if (!Array.isArray(data)) return [];
      return data
        .map((item) => ({
          src: String(item?.src || item?.url || "").trim(),
          alt: String(item?.alt || "").trim(),
        }))
        .filter((x) => x.src);
    } catch (_) {
      return [];
    }
  }

  function getCmsGalleryImages() {
    const source = document.querySelector("[data-blog-cms-gallery-source]");
    const roots = source
      ? [source, document.querySelector(".blog-content"), document.body].filter(Boolean)
      : [document.querySelector(".blog-content"), document.body].filter(Boolean);

    const sourceAttr = source?.getAttribute?.("data-blog-cms-gallery-json");
    if (sourceAttr) {
      const fromAttr = parseGalleryJson(sourceAttr);
      if (fromAttr.length) return fromAttr;
    }

    const jsonHosts = document.querySelectorAll("[data-blog-cms-gallery-json]");
    for (const host of jsonHosts) {
      const raw =
        host.getAttribute("data-blog-cms-gallery-json") || host.textContent || "";
      const fromJson = parseGalleryJson(raw);
      if (fromJson.length) return fromJson;
    }

    for (const root of roots) {
      const jsonNode = root.querySelector("[data-blog-cms-gallery-json]");
      if (!jsonNode || jsonHosts.length) continue;
      const fromJson = parseGalleryJson(jsonNode.textContent);
      if (fromJson.length) return fromJson;
    }

    if (!source) return [];
    return [...source.querySelectorAll("img")]
      .map((img) => ({
        src: img.currentSrc || img.getAttribute("src") || "",
        alt: img.getAttribute("alt") || "",
      }))
      .filter((x) => x.src);
  }

  function buildGalleryRoot(images, ariaLabel) {
    const root = document.createElement("div");
    root.className = "blog-infinite-gallery";
    const viewport = document.createElement("div");
    viewport.className = "blog-infinite-gallery__viewport";
    viewport.setAttribute("aria-label", ariaLabel || DEFAULT_ARIA);
    const track = document.createElement("div");
    track.className = "blog-infinite-gallery__track";
    track.setAttribute("role", "list");
    images.forEach((item) => {
      const fig = document.createElement("figure");
      fig.className = "blog-infinite-gallery__slide";
      fig.setAttribute("role", "listitem");
      const img = document.createElement("img");
      img.src = item.src;
      img.alt = item.alt;
      img.loading = "lazy";
      img.decoding = "async";
      img.draggable = false;
      fig.appendChild(img);
      track.appendChild(fig);
    });
    viewport.appendChild(track);
    root.appendChild(viewport);
    return root;
  }

  function isGalleryEmbedNode(node) {
    if (!node) return false;
    if (node.nodeType !== 1) return false;
    if (node.classList?.contains("blog-infinite-gallery")) return true;
    if (node.classList?.contains("blog-infinite-gallery__viewport")) return true;
    if (node.querySelector?.(".blog-infinite-gallery__viewport, .blog-infinite-gallery__track")) {
      return true;
    }
    return false;
  }

  function unwrapEmbed(node) {
    if (!node) return null;
    if (node.classList?.contains("w-embed")) {
      const inner =
        node.querySelector(".blog-infinite-gallery__viewport") ||
        node.querySelector(".blog-infinite-gallery");
      return inner?.closest(".blog-infinite-gallery") || inner || node;
    }
    return node;
  }

  function findMountInRichtext(root) {
    for (const child of root.children) {
      if (child.tagName === "H6" && GALLERY_H6.test(child.textContent || "")) {
        return { mountBefore: child, removeNodes: [child] };
      }
    }
    for (const child of root.children) {
      if (child.classList?.contains("w-embed") && isGalleryEmbedNode(child)) {
        return { mountBefore: child, removeNodes: [child] };
      }
      if (child.getAttribute?.("data-rt-embed-type") === "true" && isGalleryEmbedNode(child)) {
        return { mountBefore: child, removeNodes: [child] };
      }
      if (isGalleryEmbedNode(child)) {
        return { mountBefore: child, removeNodes: [child] };
      }
    }
    const vp = root.querySelector(".blog-infinite-gallery__viewport");
    if (vp) {
      const host =
        vp.closest(".w-embed") ||
        vp.closest("[data-rt-embed-type]") ||
        vp.closest(".blog-infinite-gallery") ||
        vp;
      return { mountBefore: host, removeNodes: [host] };
    }
    return null;
  }

  function transformRichtext(richtext) {
    if (!richtext || richtext.dataset.blogGalleryFromCmsDone === "1") return false;

    const images = getCmsGalleryImages();
    if (images.length < MIN_SLIDES) return false;

    const mountInfo = findMountInRichtext(richtext);
    if (!mountInfo) return false;

    const ariaFromEmbed =
      mountInfo.mountBefore.querySelector?.(".blog-infinite-gallery__viewport")?.getAttribute(
        "aria-label",
      ) || DEFAULT_ARIA;

    const gallery = buildGalleryRoot(images, ariaFromEmbed);
    richtext.insertBefore(gallery, mountInfo.mountBefore);
    mountInfo.removeNodes.forEach((n) => n.remove());

    richtext.dataset.blogGalleryFromCmsDone = "1";
    return true;
  }

  function initAll() {
    const roots = document.querySelectorAll(
      ".blog-post-page .blog-content .w-richtext, .blog-content .w-richtext",
    );
    let built = false;
    roots.forEach((root) => {
      if (transformRichtext(root)) built = true;
    });
    if (built && typeof window.initAllBlogInfiniteGalleries === "function") {
      window.initAllBlogInfiniteGalleries();
    }
    return built;
  }

  window.initBlogGalleryFromCms = initAll;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }
})();