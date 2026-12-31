/**
 * In-article native video from CMS video link (hidden source on template).
 * Mount = H6 marker and/or legacy rich-text video embed.
 */
(function blogVideoFromCmsModule() {
  const REV = 1;
  if (window.__blogVideoFromCmsRev >= REV) return;
  window.__blogVideoFromCmsRev = REV;

  const VIDEO_H6 = /case study\s*[—–-]\s*in-article video/i;

  function trimUrl(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return s;
    if (s.startsWith("//")) return "https:" + s;
    return s;
  }

  function getCmsVideo() {
    const source = document.querySelector("[data-blog-cms-video-source]");
    if (!source) return null;

    const url =
      trimUrl(source.getAttribute("data-video-url")) ||
      trimUrl(source.querySelector("a[href]")?.getAttribute("href")) ||
      trimUrl(source.textContent);

    if (!url) return null;

    const poster =
      trimUrl(source.getAttribute("data-video-poster")) ||
      trimUrl(source.querySelector("img")?.getAttribute("src")) ||
      "";

    const title =
      (source.getAttribute("data-video-title") || "").trim() ||
      (source.querySelector("[data-video-title]")?.textContent || "").trim();

    return { url, poster, title };
  }

  function buildVideoFigure(meta, fromLegacy) {
    const fig = document.createElement("figure");
    fig.className =
      "w-richtext-align-center w-richtext-figure-type-video blog-native-video";
    fig.style.paddingBottom = "56.25%";
    fig.setAttribute("data-rt-type", "video");
    fig.setAttribute("data-rt-align", "center");
    fig.setAttribute("data-rt-dimensions", "1920:1080");
    fig.setAttribute("data-page-url", meta.url);
    if (meta.poster) fig.setAttribute("data-poster", meta.poster);
    if (meta.title) fig.setAttribute("data-video-title", meta.title);
    else if (fromLegacy?.getAttribute?.("data-video-title")) {
      fig.setAttribute("data-video-title", fromLegacy.getAttribute("data-video-title"));
    }
    const mount = document.createElement("div");
    fig.appendChild(mount);
    return fig;
  }

  function isVideoEmbedNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.classList?.contains("blog-native-video")) return true;
    if (node.tagName === "VIDEO") return true;
    if (node.classList?.contains("w-embed") && node.querySelector("video")) return true;
    if (node.querySelector?.(".blog-native-video, video")) return true;
    return false;
  }

  function findMountInRichtext(root) {
    for (const child of root.children) {
      if (child.tagName === "H6" && VIDEO_H6.test(child.textContent || "")) {
        return { mountBefore: child, removeNodes: [child], legacy: null };
      }
    }
    for (const child of root.children) {
      if (!isVideoEmbedNode(child)) continue;
      const legacy = child.querySelector(".blog-native-video") || child;
      return { mountBefore: child, removeNodes: [child], legacy };
    }
    const fig = root.querySelector(".blog-native-video[data-page-url], video");
    if (fig) {
      const host =
        fig.closest(".w-embed") ||
        fig.closest("[data-rt-embed-type]") ||
        fig.closest("figure") ||
        fig;
      const legacy = host.matches?.(".blog-native-video")
        ? host
        : host.querySelector?.(".blog-native-video");
      return { mountBefore: host, removeNodes: [host], legacy };
    }
    return null;
  }

  function transformRichtext(richtext) {
    if (!richtext || richtext.dataset.blogVideoFromCmsDone === "1") return false;

    const meta = getCmsVideo();
    if (!meta?.url) return false;

    const mountInfo = findMountInRichtext(richtext);
    if (!mountInfo) return false;

    const figure = buildVideoFigure(meta, mountInfo.legacy);
    richtext.insertBefore(figure, mountInfo.mountBefore);
    mountInfo.removeNodes.forEach((n) => n.remove());

    richtext.dataset.blogVideoFromCmsDone = "1";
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
    if (built && typeof window.initBlogNativeVideoFigures === "function") {
      window.initBlogNativeVideoFigures();
    }
    return built;
  }

  window.initBlogVideoFromCms = initAll;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }
})();