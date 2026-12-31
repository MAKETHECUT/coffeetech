/**
 * Blog in-article infinite horizontal gallery (Aristo about-slider pattern).
 * — clones for seamless loop
 * — vertical page scroll drives horizontal motion while in view
 * — drag + snap; wheel nudge when hovered in view
 */
(function blogInfiniteGalleryModule() {
  const GALLERY_REV = 4;
  if (window.__blogInfiniteGalleryRev >= GALLERY_REV) return;
  window.__blogInfiniteGalleryRev = GALLERY_REV;

  const MOBILE_BREAKPOINT = 650;
  const CLONE_ATTR = "data-blog-gallery-clone";
  const ZOOM_IMG_DURATION = 0.8;
  const ZOOM_IMG_EASE_CSS = "cubic-bezier(.4,.05,0,.99)";

  function parseCubicBezier(ease) {
    if (typeof ease !== "string") return ease;
    const match = ease.match(/cubic-bezier\(([^)]+)\)/);
    if (!match) return ease;
    const parts = match[1].split(",").map((v) => parseFloat(v.trim()));
    if (parts.length !== 4) return ease;
    const [x1, y1, x2, y2] = parts;
    return (t) => {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      const ax = 3 * x1;
      const bx = 3 * (x2 - x1) - ax;
      const cx = 1 - ax - bx;
      const ay = 3 * y1;
      const by = 3 * (y2 - y1) - ay;
      const cy = 1 - ay - by;
      const sampleX = (u) => ((cx * u + bx) * u + ax) * u;
      const sampleY = (u) => ((cy * u + by) * u + ay) * u;
      const solve = (progress) => {
        let u = progress;
        for (let i = 0; i < 8; i++) {
          const err = sampleX(u) - progress;
          if (Math.abs(err) < 1e-6) return sampleY(u);
          const slope = (3 * cx * u + 2 * bx) * u + ax;
          if (Math.abs(slope) < 1e-6) break;
          u -= err / slope;
        }
        let lo = 0;
        let hi = 1;
        u = progress;
        for (let i = 0; i < 8; i++) {
          const x = sampleX(u);
          if (Math.abs(x - progress) < 1e-6) return sampleY(u);
          progress > x ? (lo = u) : (hi = u);
          u = 0.5 * (hi - lo) + lo;
        }
        return sampleY(u);
      };
      return solve(t);
    };
  }

  const ZOOM_IMG_EASE = parseCubicBezier(ZOOM_IMG_EASE_CSS);
  const LIGHTBOX_NAV_DURATION = 0.6;
  const LIGHTBOX_NAV_PROGRESS_GATE = 0.8;
  const LIGHTBOX_NAV_EASE = parseCubicBezier("cubic-bezier(.36,.05,.01,.99)");
  const LIGHTBOX_NAV_CLIP_VISIBLE = "inset(0% 0% 0% 0%)";
  const LIGHTBOX_NAV_CLIP_FROM_NEXT = "inset(0% 100% 0% 0%)";
  const LIGHTBOX_NAV_CLIP_FROM_PREV = "inset(0% 0% 0% 100%)";
  const LIGHTBOX_NAV_SCALE_FROM = 1.5;
  const LIGHTBOX_NAV_SCALE_OUT = 1.3;
  const LIGHTBOX_NAV_TRANSLATE_OUT_X = 50;
  const LIGHTBOX_STACK_DIM_MAX = 0.52;
  const LIGHTBOX_WHEEL_THRESHOLD = 40;
  const LIGHTBOX_WHEEL_COOLDOWN_MS = 320;
  const LIGHTBOX_SWIPE_THRESHOLD_PX = 48;
  const LIGHTBOX_TOUCH_COOLDOWN_MS = 90;
  const ZOOM_BTN_MARKUP =
    '<span class="blog-infinite-gallery__zoom-icon" aria-hidden="true">' +
    '<svg viewBox="0 0 24 24" focusable="false">' +
    '<circle cx="10.5" cy="10.5" r="6.25" fill="none" stroke="currentColor" stroke-width="1.75"/>' +
    '<path fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" d="M16 16l5.5 5.5"/>' +
    "</svg></span>";

  let activeLightbox = null;
  let lightboxWheelAccum = 0;
  let lightboxWheelCooldownUntil = 0;

  function applyLightboxCursor() {
    if (!isLightboxScrollLocked()) return;
    const cursor = document.getElementById("cursor");
    if (!cursor) return;
    cursor.querySelector(".cursor__scroll-progress")?.remove();
    cursor.querySelector(".cursor__scroll-ring")?.remove();
    cursor.classList.remove(
      "change",
      "enter",
      "explore",
      "drag",
      "play",
      "arrow",
      "rotate",
      "soon",
    );
    cursor.classList.add("scroll");
  }

  function clearLightboxCursor() {
    const cursor = document.getElementById("cursor");
    cursor?.classList.remove("scroll");
    cursor?.style.removeProperty("--lightbox-scroll-progress");
    delete cursor?.dataset.scrollDir;
  }

  function getGallerySlideImages(galleryRoot) {
    if (!galleryRoot) return [];
    return Array.from(
      galleryRoot.querySelectorAll(
        `.blog-infinite-gallery__slide:not([${CLONE_ATTR}]) img`,
      ),
    );
  }

  function findImageIndex(images, sourceImg) {
    const src = sourceImg.currentSrc || sourceImg.src;
    return images.findIndex((img) => {
      const a = img.currentSrc || img.src;
      return img === sourceImg || a === src;
    });
  }

  function wrapLightboxIndex(index, step, length) {
    if (length <= 0) return 0;
    return (index + step + length) % length;
  }

  function readElementBox(el) {
    const r = el.getBoundingClientRect();
    return { top: r.top, left: r.left, width: r.width, height: r.height };
  }

  function applyLightboxImgBox(img, box, radius = 0) {
    const values = {
      position: "fixed",
      margin: 0,
      padding: 0,
      top: box.top,
      left: box.left,
      width: box.width,
      height: box.height,
      objectFit: "cover",
      objectPosition: "center center",
      borderRadius: radius,
      opacity: 1,
    };
    if (typeof gsap !== "undefined") gsap.set(img, values);
    else
      Object.assign(
        img.style,
        {
          position: "fixed",
          margin: "0",
          padding: "0",
          objectFit: "cover",
          objectPosition: "center center",
          top: `${box.top}px`,
          left: `${box.left}px`,
          width: `${box.width}px`,
          height: `${box.height}px`,
          borderRadius: radius,
          opacity: "1",
        },
      );
  }

  function applyLightboxRevealBox(el, box, radius = 0) {
    const values = {
      position: "fixed",
      margin: 0,
      padding: 0,
      overflow: "hidden",
      top: box.top,
      left: box.left,
      width: box.width,
      height: box.height,
      borderRadius: radius,
    };
    if (typeof gsap !== "undefined") gsap.set(el, values);
    else
      Object.assign(el.style, {
        position: "fixed",
        margin: "0",
        padding: "0",
        overflow: "hidden",
        top: `${box.top}px`,
        left: `${box.left}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        borderRadius: radius,
      });
  }

  function applyLightboxFrame(frame, img, box, radius = 0) {
    applyLightboxRevealBox(frame, box, radius);
    applyLightboxStackImgFill(img);
  }

  function applyLightboxStackImgFill(img) {
    const values = {
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      objectFit: "cover",
      objectPosition: "center center",
      transformOrigin: "50% 50%",
    };
    if (typeof gsap !== "undefined") gsap.set(img, values);
    else
      Object.assign(img.style, {
        position: "absolute",
        top: "0",
        left: "0",
        width: "100%",
        height: "100%",
        objectFit: "cover",
        objectPosition: "center center",
        transformOrigin: "50% 50%",
      });
  }

  function applyStackDimBox(dim, box) {
    if (typeof gsap !== "undefined") {
      gsap.set(dim, {
        position: "fixed",
        top: box.top,
        left: box.left,
        width: box.width,
        height: box.height,
        borderRadius: 0,
      });
    } else {
      Object.assign(dim.style, {
        position: "fixed",
        top: `${box.top}px`,
        left: `${box.left}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        borderRadius: "0",
      });
    }
  }

  function killLightboxLayerTweens(lb) {
    if (typeof gsap === "undefined" || !lb) return;
    gsap.killTweensOf([
      lb.zoomImgBase,
      lb.zoomImgStack,
      lb.stackReveal,
      lb.stackDim,
    ]);
    gsap.set(lb.zoomImgBase, {
      clearProps: "scale,x,xPercent,clipPath,transform,transformOrigin",
    });
    if (lb.stackReveal) {
      gsap.set(lb.stackReveal, { clearProps: "clipPath,transform" });
    }
    if (lb.zoomImgStack) {
      gsap.set(lb.zoomImgStack, { clearProps: "scale,transform,transformOrigin" });
    }
  }

  function updateLightboxThumbTarget(lb, sourceImg) {
    const slide = sourceImg.closest(".blog-infinite-gallery__slide");
    lb.sourceRect = sourceImg.getBoundingClientRect();
    lb.sourceRadius = slide ? getComputedStyle(slide).borderRadius : "0";
  }

  function getLightboxNavProgress(lb) {
    if (!lb?.isNavigating || !lb.tween) return 1;
    const p = lb.tween.progress();
    return typeof p === "number" ? p : 1;
  }

  function canAdvanceLightboxNav(lb) {
    if (!lb?.isNavigating) return true;
    return getLightboxNavProgress(lb) >= LIGHTBOX_NAV_PROGRESS_GATE;
  }

  function settleLightboxNavInstant(lb) {
    if (!lb?.isNavigating) return;
    lb.tween?.kill?.();
    killLightboxLayerTweens(lb);
    const idx = lb.navTargetIndex != null ? lb.navTargetIndex : lb.imageIndex;
    const sourceImg = lb.images[idx];
    if (!sourceImg) {
      lb.isNavigating = false;
      lb.navTargetIndex = null;
      return;
    }
    const target = computeFullscreenImageSize(sourceImg);
    const src = sourceImg.currentSrc || sourceImg.src;
    lb.zoomImgBase.src = src;
    lb.zoomImgBase.alt = sourceImg.alt || "";
    applyLightboxFrame(lb.baseReveal, lb.zoomImgBase, target, 0);
    if (typeof gsap !== "undefined") {
      gsap.set(lb.zoomImgBase, {
        clearProps: "scale,x,xPercent,transform,transformOrigin",
      });
      gsap.set(lb.stackReveal, {
        visibility: "hidden",
        clearProps: "clipPath",
      });
      gsap.set(lb.zoomImgStack, {
        clearProps: "scale,transform,transformOrigin",
      });
      gsap.set(lb.stackDim, { opacity: 0 });
    }
    lb.imageIndex = idx;
    lb.imageSrc = src;
    lb.displayBox = { ...target };
    updateLightboxThumbTarget(lb, sourceImg);
    lb.isNavigating = false;
    lb.navTargetIndex = null;
  }

  function navigateBlogGalleryLightbox(step) {
    const lb = activeLightbox;
    if (!lb?.isOpen || lb.isClosing) return false;
    if (!lb.images?.length || lb.images.length < 2) return false;

    if (lb.isNavigating) {
      if (!canAdvanceLightboxNav(lb)) return false;
      settleLightboxNavInstant(lb);
    }

    const nextIndex = wrapLightboxIndex(lb.imageIndex, step, lb.images.length);
    const sourceImg = lb.images[nextIndex];
    if (!sourceImg) return false;

    const target = computeFullscreenImageSize(sourceImg);
    const navDuration = prefersReducedMotion() ? 0.12 : LIGHTBOX_NAV_DURATION;
    const nextSrc = sourceImg.currentSrc || sourceImg.src;
    const nextAlt = sourceImg.alt || "";
    const isNext = step > 0;
    const enterClip = isNext
      ? LIGHTBOX_NAV_CLIP_FROM_NEXT
      : LIGHTBOX_NAV_CLIP_FROM_PREV;
    const baseBox =
      lb.displayBox || readElementBox(lb.baseReveal || lb.zoomImgBase);

    lb.navTargetIndex = nextIndex;
    lb.isNavigating = true;
    lb.tween?.kill?.();
    killLightboxLayerTweens(lb);

    if (typeof gsap === "undefined") {
      lb.zoomImgBase.src = nextSrc;
      lb.zoomImgBase.alt = nextAlt;
      applyLightboxFrame(lb.baseReveal, lb.zoomImgBase, target, 0);
      lb.imageIndex = nextIndex;
      lb.imageSrc = nextSrc;
      lb.displayBox = target;
      updateLightboxThumbTarget(lb, sourceImg);
      gsap?.set?.(lb.stackDim, { opacity: 0 });
      gsap?.set?.(lb.stackReveal, { visibility: "hidden" });
      lb.isNavigating = false;
      lb.navTargetIndex = null;
      return true;
    }

    applyStackDimBox(lb.stackDim, baseBox);
    gsap.set(lb.stackDim, { opacity: 0 });
    gsap.set(lb.zoomImgBase, {
      scale: 1,
      xPercent: 0,
      transformOrigin: "50% 50%",
    });
    applyLightboxRevealBox(lb.stackReveal, target, 0);
    applyLightboxStackImgFill(lb.zoomImgStack);
    lb.zoomImgStack.src = nextSrc;
    lb.zoomImgStack.alt = nextAlt;
    gsap.set(lb.stackReveal, {
      visibility: "visible",
      opacity: 1,
      clipPath: enterClip,
      zIndex: 3,
    });
    gsap.set(lb.zoomImgStack, { scale: LIGHTBOX_NAV_SCALE_FROM });

    const tl = gsap.timeline({
      onComplete: () => {
        lb.zoomImgBase.src = nextSrc;
        lb.zoomImgBase.alt = nextAlt;
        applyLightboxFrame(lb.baseReveal, lb.zoomImgBase, target, 0);
        gsap.set(lb.zoomImgBase, {
          clearProps: "scale,x,xPercent,transform,transformOrigin",
        });
        gsap.set(lb.zoomImgStack, {
          clearProps: "scale,transform,transformOrigin",
        });
        gsap.set(lb.stackReveal, {
          visibility: "hidden",
          clearProps: "clipPath",
        });
        gsap.set(lb.stackDim, { opacity: 0 });
        lb.imageIndex = nextIndex;
        lb.imageSrc = nextSrc;
        lb.displayBox = target;
        updateLightboxThumbTarget(lb, sourceImg);
        lb.isNavigating = false;
        lb.navTargetIndex = null;
      },
    });

    tl.to(
      lb.stackDim,
      {
        opacity: LIGHTBOX_STACK_DIM_MAX,
        duration: navDuration * 0.35,
        ease: LIGHTBOX_NAV_EASE,
      },
      0,
    );
    tl.to(
      lb.stackReveal,
      {
        clipPath: LIGHTBOX_NAV_CLIP_VISIBLE,
        duration: navDuration,
        ease: LIGHTBOX_NAV_EASE,
      },
      0,
    );
    tl.to(
      lb.zoomImgStack,
      {
        scale: 1,
        duration: navDuration,
        ease: LIGHTBOX_NAV_EASE,
      },
      0,
    );
    tl.to(
      lb.zoomImgBase,
      {
        scale: LIGHTBOX_NAV_SCALE_OUT,
        xPercent: isNext ? LIGHTBOX_NAV_TRANSLATE_OUT_X : -LIGHTBOX_NAV_TRANSLATE_OUT_X,
        duration: navDuration,
        ease: LIGHTBOX_NAV_EASE,
      },
      0,
    );
    tl.to(
      lb.stackDim,
      {
        opacity: 0,
        duration: navDuration * 0.4,
        ease: LIGHTBOX_NAV_EASE,
      },
      navDuration * 0.45,
    );

    lb.tween = tl;
    return true;
  }

  function onLightboxTouchStart(e) {
    const lb = activeLightbox;
    if (!lb?.isOpen || lb.isClosing) return;
    const t = e.touches?.[0];
    if (!t) return;
    lb.touchStartX = t.clientX;
    lb.touchStartY = t.clientY;
  }

  function onLightboxTouchEnd(e) {
    const lb = activeLightbox;
    if (!lb?.isOpen || lb.isClosing) return;
    if (lb.touchStartX == null || lb.touchStartY == null) return;
    const t = e.changedTouches?.[0];
    if (!t) return;

    const dx = t.clientX - lb.touchStartX;
    const dy = t.clientY - lb.touchStartY;
    lb.touchStartX = null;
    lb.touchStartY = null;

    if (Math.abs(dx) < LIGHTBOX_SWIPE_THRESHOLD_PX) return;
    if (Math.abs(dx) <= Math.abs(dy)) return;

    const now = performance.now();
    if (!canTriggerLightboxNavNow(lb, now)) return;

    const step = dx < 0 ? 1 : -1;
    if (navigateBlogGalleryLightbox(step)) {
      lightboxWheelCooldownUntil = now + LIGHTBOX_TOUCH_COOLDOWN_MS;
    }
  }

  function onLightboxWheel(e) {
    const lb = activeLightbox;
    if (!lb?.isOpen || lb.isClosing) return;

    e.preventDefault();
    e.stopPropagation();

    const now = performance.now();
    if (!canTriggerLightboxNavNow(lb, now)) return;

    lightboxWheelAccum += e.deltaY;
    if (Math.abs(lightboxWheelAccum) < LIGHTBOX_WHEEL_THRESHOLD) return;

    const step = lightboxWheelAccum > 0 ? 1 : -1;
    lightboxWheelAccum = 0;

    if (navigateBlogGalleryLightbox(step)) {
      lightboxWheelCooldownUntil = now + LIGHTBOX_WHEEL_COOLDOWN_MS;
    }
  }

  function canTriggerLightboxNavNow(lb, now) {
    if (lb?.isNavigating) return canAdvanceLightboxNav(lb);
    return now >= lightboxWheelCooldownUntil;
  }

  function isLightboxScrollLocked() {
    const lb = activeLightbox;
    return !!(lb && (lb.isOpen || lb.isClosing));
  }

  function lockPageScrollForLightbox() {
    const lock = { usedSmooth: false, prevBodyOverflow: document.body.style.overflow };
    const smooth = window.customSmoothScroll;
    if (smooth && typeof smooth.stop === "function") {
      lock.usedSmooth = true;
      smooth.stop();
      const y = smooth.currentScroll;
      smooth.targetScroll = y;
      smooth.currentScroll = y;
      if ("momentumVelocity" in smooth) smooth.momentumVelocity = 0;
      if ("currentTime" in smooth) smooth.currentTime = 0;
    }
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("blog-gallery-lightbox-open");
    return lock;
  }

  function unlockPageScrollForLightbox(lock) {
    if (!lock) return;
    document.documentElement.classList.remove("blog-gallery-lightbox-open");
    document.body.style.overflow = lock.prevBodyOverflow ?? "";
    if (lock.usedSmooth && window.customSmoothScroll?.start) {
      const smooth = window.customSmoothScroll;
      const y = smooth.currentScroll;
      smooth.targetScroll = y;
      smooth.start();
    }
    const scrollY = getPageScrollY();
    document.querySelectorAll(".blog-infinite-gallery").forEach((root) => {
      const inst = root.__blogInfiniteGalleryInstance;
      if (inst) inst.lastPageScrollY = scrollY;
    });
  }

  function computeFullscreenImageSize(sourceImg) {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const nw = sourceImg.naturalWidth || 3;
    const nh = sourceImg.naturalHeight || 4;
    const ratio = nw / nh;
    let height = vh;
    let width = height * ratio;
    if (width > vw) {
      width = vw;
      height = width / ratio;
    }
    return {
      width,
      height,
      left: (vw - width) / 2,
      top: (vh - height) / 2,
    };
  }

  function onLightboxKeydown(e) {
    const lb = activeLightbox;
    const now = performance.now();
    if (e.key === "Escape") closeBlogGalleryLightbox();
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      if (!canTriggerLightboxNavNow(lb, now)) return;
      if (navigateBlogGalleryLightbox(1)) {
        lightboxWheelCooldownUntil = now + LIGHTBOX_WHEEL_COOLDOWN_MS;
      }
    }
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      if (!canTriggerLightboxNavNow(lb, now)) return;
      if (navigateBlogGalleryLightbox(-1)) {
        lightboxWheelCooldownUntil = now + LIGHTBOX_WHEEL_COOLDOWN_MS;
      }
    }
  }

  function closeBlogGalleryLightbox() {
    const lb = activeLightbox;
    if (!lb || lb.isClosing) return;
    lb.isClosing = true;
    lb.isOpen = false;
    window.removeEventListener("keydown", onLightboxKeydown);
    if (lb.onWheel) {
      window.removeEventListener("wheel", lb.onWheel, { capture: true });
    }
    if (lb.onTouchStart) {
      lb.overlay?.removeEventListener("touchstart", lb.onTouchStart);
    }
    if (lb.onTouchEnd) {
      lb.overlay?.removeEventListener("touchend", lb.onTouchEnd);
    }
    lb.overlay?.removeEventListener("mouseenter", applyLightboxCursor);
    lb.overlay?.removeEventListener("mousemove", applyLightboxCursor);

    const imgDuration = prefersReducedMotion() ? 0.2 : ZOOM_IMG_DURATION;
    const finish = () => {
      lb.tween?.kill?.();
      killLightboxLayerTweens(lb);
      lb.overlay.remove();
      unlockPageScrollForLightbox(lb.scrollLock);
      clearLightboxCursor();
      lightboxWheelCooldownUntil = 0;
      activeLightbox = null;
    };

    lb.overlay.classList.remove("is-open");

    if (typeof gsap === "undefined") {
      finish();
      return;
    }

    lb.tween?.kill?.();
    killLightboxLayerTweens(lb);
    gsap.set(lb.stackReveal, { visibility: "hidden", opacity: 0 });
    gsap.set(lb.stackDim, { opacity: 0 });
    gsap.set(lb.zoomImgBase, { clearProps: "clipPath", opacity: 1 });

    let targetRect = lb.sourceRect;
    const live = lb.images?.[lb.imageIndex];
    if (live) targetRect = live.getBoundingClientRect();

    gsap.to(lb.baseReveal, {
      top: targetRect.top,
      left: targetRect.left,
      width: targetRect.width,
      height: targetRect.height,
      borderRadius: lb.sourceRadius,
      duration: imgDuration,
      ease: ZOOM_IMG_EASE,
      overwrite: true,
      onComplete: finish,
    });
  }

  function openBlogGalleryLightbox(sourceImg) {
    if (activeLightbox?.isOpen || activeLightbox?.isClosing) return;
    if (typeof gsap === "undefined") return;

    const gallery = sourceImg.closest(".blog-infinite-gallery");
    const images = getGallerySlideImages(gallery);
    const imageIndex = findImageIndex(images, sourceImg);
    const slide = sourceImg.closest(".blog-infinite-gallery__slide");
    const rect = sourceImg.getBoundingClientRect();
    const radius = slide ? getComputedStyle(slide).borderRadius : "0";
    const imageSrc = sourceImg.currentSrc || sourceImg.src;

    const overlay = document.createElement("div");
    overlay.className = "blog-gallery-lightbox";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", sourceImg.alt || "Enlarged gallery image");

    const backdrop = document.createElement("button");
    backdrop.type = "button";
    backdrop.className = "blog-gallery-lightbox__backdrop";
    backdrop.setAttribute("aria-label", "Close enlarged image");

    const stage = document.createElement("div");
    stage.className = "blog-gallery-lightbox__stage";

    const baseReveal = document.createElement("div");
    baseReveal.className = "blog-gallery-lightbox__base-reveal";

    const zoomImgBase = document.createElement("img");
    zoomImgBase.className =
      "blog-gallery-lightbox__img blog-gallery-lightbox__img--base";
    zoomImgBase.src = imageSrc;
    zoomImgBase.alt = sourceImg.alt || "";
    zoomImgBase.draggable = false;
    zoomImgBase.decoding = "async";

    baseReveal.append(zoomImgBase);

    const stackDim = document.createElement("div");
    stackDim.className = "blog-gallery-lightbox__stack-dim";
    stackDim.setAttribute("aria-hidden", "true");

    const stackReveal = document.createElement("div");
    stackReveal.className = "blog-gallery-lightbox__stack-reveal";

    const zoomImgStack = document.createElement("img");
    zoomImgStack.className =
      "blog-gallery-lightbox__img blog-gallery-lightbox__img--stack";
    zoomImgStack.alt = "";
    zoomImgStack.draggable = false;
    zoomImgStack.decoding = "async";

    stackReveal.append(zoomImgStack);
    stage.append(baseReveal, stackDim, stackReveal);
    overlay.append(backdrop, stage);

    const thumbBox = {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    };
    applyLightboxFrame(baseReveal, zoomImgBase, thumbBox, radius);
    if (typeof gsap !== "undefined") {
      gsap.set(stackReveal, { visibility: "hidden", opacity: 0 });
      gsap.set(stackDim, { opacity: 0 });
    }

    const scrollLock = lockPageScrollForLightbox();
    document.body.appendChild(overlay);
    overlay.offsetHeight;

    const target = computeFullscreenImageSize(sourceImg);
    const imgDuration = prefersReducedMotion() ? 0.25 : ZOOM_IMG_DURATION;

    overlay.classList.add("is-open");

    const tween =
      typeof gsap !== "undefined"
        ? gsap.to(baseReveal, {
            top: target.top,
            left: target.left,
            width: target.width,
            height: target.height,
            borderRadius: 0,
            duration: imgDuration,
            ease: ZOOM_IMG_EASE,
          })
        : null;

    lightboxWheelAccum = 0;
    lightboxWheelCooldownUntil = 0;

    const initialIndex = imageIndex >= 0 ? imageIndex : 0;
    activeLightbox = {
      overlay,
      backdrop,
      stage,
      baseReveal,
      zoomImgBase,
      stackReveal,
      zoomImgStack,
      stackDim,
      gallery,
      images,
      imageIndex: initialIndex,
      displayBox: null,
      sourceRect: rect,
      sourceRadius: radius,
      imageSrc,
      tween,
      scrollLock,
      onWheel: onLightboxWheel,
      onTouchStart: onLightboxTouchStart,
      onTouchEnd: onLightboxTouchEnd,
      touchStartX: null,
      touchStartY: null,
      isOpen: true,
      isClosing: false,
      isNavigating: false,
      navTargetIndex: null,
    };

    if (tween) {
      tween.eventCallback("onComplete", () => {
        if (activeLightbox?.zoomImgBase === zoomImgBase) {
          activeLightbox.displayBox = { ...target };
        }
      });
    } else {
      activeLightbox.displayBox = { ...target };
    }

    backdrop.addEventListener("click", closeBlogGalleryLightbox);
    window.addEventListener("keydown", onLightboxKeydown);
    window.addEventListener("wheel", onLightboxWheel, {
      passive: false,
      capture: true,
    });
    overlay.addEventListener("touchstart", onLightboxTouchStart, {
      passive: true,
    });
    overlay.addEventListener("touchend", onLightboxTouchEnd, { passive: true });
    overlay.addEventListener("mouseenter", applyLightboxCursor);
    overlay.addEventListener("mousemove", applyLightboxCursor);
    applyLightboxCursor();
  }

  function getPageScrollY() {
    const smooth = window.customSmoothScroll;
    if (smooth) {
      if (typeof smooth.currentScroll === "number") return smooth.currentScroll;
      if (typeof smooth.scroll === "number") return smooth.scroll;
    }
    return window.scrollY || document.documentElement.scrollTop || 0;
  }

  function prefersReducedMotion() {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (_) {
      return false;
    }
  }

  class BlogInfiniteGallery {
    constructor(root) {
      this.root = root;
      this.container = root.querySelector(".blog-infinite-gallery__track");
      if (!this.container) return;

      this.scrollX = 0;
      this.smoothScrollX = 0;
      this.totalWidth = 0;
      this.originalWidth = 0;
      this.isDragging = false;
      this.dragStartX = 0;
      this.lastPageScrollY = getPageScrollY();
      this.pageScrollBaseY = null;
      this.pageScrollBaseX = null;
      this._pageScrollSyncBound = false;
      this.pendingTouch = false;
      this.touchAxisLock = null;
      this.touchHadHorizontalLock = false;
      this.lastFrameTime = 0;
      this.touchDragListening = false;
      this.snapScrollPositions = [];
      this.isSnapping = false;
      this.willSnapOnEnd = false;
      this.rafId = null;
      this.reducedMotion = prefersReducedMotion();

      this.updateMotionSettings();

      this.onRootTouchMove = (e) => this.onDragMove(e);
      this.onWheel = (e) => this.handleWheel(e);
      this.onResize = () => this.handleResize();

      this.stripClones();
      this.originalItems = this.getOriginalItems();
      if (this.originalItems.length === 0) return;

      this.ensureZoomButtons();

      if (this.reducedMotion) {
        this.root.classList.add("is-gallery-static");
        this.applySideMargins();
        this.bindZoomEvents();
        this.root.__blogInfiniteGalleryInstance = this;
        return;
      }

      this.applySideMargins();
      this.cloneItems();
      this.calculateDimensions(true);
      this.reanchorPageScroll();
      this.commitTrackTransform();
      this.bindEvents();
      this.bindZoomEvents();
      this.animate();
      this.remeasureWhenReady();
      this.root.__blogInfiniteGalleryInstance = this;
    }

    destroy() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      if (this.onWheel) window.removeEventListener("wheel", this.onWheel);
      if (this.onResize) window.removeEventListener("resize", this.onResize);
      if (this.boundMove) window.removeEventListener("mousemove", this.boundMove);
      if (this.boundEnd) window.removeEventListener("mouseup", this.boundEnd);
      this.disableTouchDrag();
      this.unbindSmoothScrollSync();
      this.unbindZoomEvents();
      this.stripClones();
      this.root.__blogInfiniteGalleryInstance = null;
    }

    resetPageScrollAnchor() {
      this.pageScrollBaseY = null;
      this.pageScrollBaseX = null;
    }

    reanchorPageScroll() {
      this.pageScrollBaseY = getPageScrollY();
      this.pageScrollBaseX = this.scrollX;
    }

    ensurePageScrollAnchor() {
      if (this.pageScrollBaseY !== null && this.pageScrollBaseX !== null) return;
      this.reanchorPageScroll();
    }

    commitTrackTransform() {
      if (!this.container) return;
      this.container.style.transform = `translate3d(${-this.smoothScrollX}px, 0, 0)`;
    }

    usesMobilePageScrollSync() {
      return window.innerWidth <= MOBILE_BREAKPOINT;
    }

    pageScrollUsesAbsoluteMap() {
      return (
        this.usesMobilePageScrollSync() && this._pageScrollSyncBound
      );
    }

    isMobilePageScrollDrive() {
      return (
        this.usesMobilePageScrollSync() &&
        !this.isDragging &&
        !this.isSnapping &&
        this.touchAxisLock !== "x"
      );
    }

    ensurePageScrollSync() {
      if (this._pageScrollSyncBound || !this.usesMobilePageScrollSync()) return;
      const smooth = window.customSmoothScroll;
      if (!smooth?.on) return;
      this.onPageScrollSync = () => {
        if (window.innerWidth > MOBILE_BREAKPOINT) return;
        if (this.isDragging || this.touchAxisLock === "x") return;
        this.syncScrollFromPage();
      };
      smooth.on("scroll", this.onPageScrollSync);
      this._pageScrollSyncBound = true;
    }

    bindSmoothScrollSync() {
      this.ensurePageScrollSync();
      if (this._pageScrollSyncBound || this._pageScrollSyncPoll) return;
      this._pageScrollSyncPoll = setInterval(() => {
        this.ensurePageScrollSync();
        if (this._pageScrollSyncBound) clearInterval(this._pageScrollSyncPoll);
      }, 50);
      setTimeout(() => clearInterval(this._pageScrollSyncPoll), 15000);
    }

    unbindSmoothScrollSync() {
      if (this._pageScrollSyncPoll) clearInterval(this._pageScrollSyncPoll);
      const smooth = window.customSmoothScroll;
      if (smooth?.off && this.onPageScrollSync && this._pageScrollSyncBound) {
        smooth.off("scroll", this.onPageScrollSync);
      }
      this._pageScrollSyncBound = false;
    }

    ensureZoomButtons() {
      this.originalItems.forEach((slide) => {
        if (slide.querySelector(".blog-infinite-gallery__zoom")) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "blog-infinite-gallery__zoom";
        btn.setAttribute("aria-label", "View image larger");
        btn.innerHTML = ZOOM_BTN_MARKUP;
        slide.appendChild(btn);
      });
    }

    bindZoomEvents() {
      if (this.root.dataset.blogGalleryZoomBound === "1") return;
      this.root.dataset.blogGalleryZoomBound = "1";

      this.onZoomPointerDown = (e) => {
        if (e.target.closest(".blog-infinite-gallery__zoom")) e.stopPropagation();
      };
      this.onZoomClick = (e) => {
        const btn = e.target.closest(".blog-infinite-gallery__zoom");
        if (!btn || !this.root.contains(btn)) return;
        e.preventDefault();
        e.stopPropagation();
        const img = btn.closest(".blog-infinite-gallery__slide")?.querySelector("img");
        if (img) openBlogGalleryLightbox(img);
      };

      this.root.addEventListener("mousedown", this.onZoomPointerDown);
      this.root.addEventListener("touchstart", this.onZoomPointerDown, {
        passive: true,
      });
      this.root.addEventListener("click", this.onZoomClick);
    }

    unbindZoomEvents() {
      if (this.root.dataset.blogGalleryZoomBound !== "1") return;
      delete this.root.dataset.blogGalleryZoomBound;
      if (this.onZoomPointerDown) {
        this.root.removeEventListener("mousedown", this.onZoomPointerDown);
        this.root.removeEventListener("touchstart", this.onZoomPointerDown);
      }
      if (this.onZoomClick) {
        this.root.removeEventListener("click", this.onZoomClick);
      }
    }

    getOriginalItems() {
      return Array.from(
        this.container.querySelectorAll(
          `.blog-infinite-gallery__slide:not([${CLONE_ATTR}])`,
        ),
      );
    }

    remeasureWhenReady() {
      const imgs = this.originalItems
        .map((item) => item.querySelector("img"))
        .filter(Boolean);
      Promise.all(
        imgs.map(
          (img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((resolve) => {
                  img.addEventListener("load", resolve, { once: true });
                  img.addEventListener("error", resolve, { once: true });
                }),
        ),
      ).then(() => this.calculateDimensions());
      window.addEventListener("load", () => this.calculateDimensions(), {
        once: true,
      });
    }

    stripClones() {
      this.container
        ?.querySelectorAll(`[${CLONE_ATTR}]`)
        .forEach((node) => node.remove());
    }

    cloneItems() {
      const fragmentBefore = document.createDocumentFragment();
      const fragmentAfter = document.createDocumentFragment();
      this.originalItems.forEach((item) => {
        const cloneBefore = item.cloneNode(true);
        cloneBefore.setAttribute(CLONE_ATTR, "true");
        cloneBefore.setAttribute("aria-hidden", "true");
        fragmentBefore.appendChild(cloneBefore);

        const cloneAfter = item.cloneNode(true);
        cloneAfter.setAttribute(CLONE_ATTR, "true");
        cloneAfter.setAttribute("aria-hidden", "true");
        fragmentAfter.appendChild(cloneAfter);
      });
      this.container.insertBefore(fragmentBefore, this.container.firstChild);
      this.container.appendChild(fragmentAfter);
    }

    applySideMargins() {
      const sideMargin = 0;
      this.container.style.paddingLeft = `${sideMargin}px`;
      this.container.style.paddingRight = `${sideMargin}px`;
    }

    calculateDimensions(isInitial = false) {
      const children = Array.from(this.container.children);
      const third = children.length / 3;
      if (third < 1) return;

      const prevOriginalWidth = this.originalWidth;
      const first = children[0];
      const midFirst = children[third];
      const last = children[children.length - 1];

      this.originalWidth = midFirst.offsetLeft - first.offsetLeft;
      this.totalWidth = last.offsetLeft + last.offsetWidth - first.offsetLeft;
      if (this.originalWidth <= 0) return;

      if (isInitial || prevOriginalWidth <= 0) {
        this.scrollX = this.originalWidth;
        this.smoothScrollX = this.originalWidth;
      } else {
        let phase = this.scrollX - prevOriginalWidth;
        phase = ((phase % prevOriginalWidth) + prevOriginalWidth) % prevOriginalWidth;
        this.scrollX = this.originalWidth + phase;
        let smoothPhase = this.smoothScrollX - prevOriginalWidth;
        smoothPhase =
          ((smoothPhase % prevOriginalWidth) + prevOriginalWidth) %
          prevOriginalWidth;
        this.smoothScrollX = this.originalWidth + smoothPhase;
      }

      this.rebuildSnapPositions();
      if (!isInitial && this.usesMobilePageScrollSync()) {
        this.reanchorPageScroll();
        this.commitTrackTransform();
      }
    }

    rebuildSnapPositions() {
      const children = Array.from(this.container.children);
      const third = children.length / 3;
      if (third < 1) {
        this.snapScrollPositions = [];
        return;
      }
      this.snapScrollPositions = children
        .slice(third, third * 2)
        .map((item) => item.offsetLeft);
    }

    snapToNearestImage() {
      const snaps = this.snapScrollPositions;
      const originalWidth = this.originalWidth;
      if (!snaps.length || originalWidth <= 0) return;

      let best = this.scrollX;
      let bestDist = Infinity;
      for (const snap of snaps) {
        for (let wrap = -1; wrap <= 1; wrap++) {
          const candidate = snap + wrap * originalWidth;
          const dist = Math.abs(candidate - this.scrollX);
          if (dist < bestDist) {
            bestDist = dist;
            best = candidate;
          }
        }
      }
      this.scrollX = best;
      this.handleInfiniteScroll();
      this.isSnapping = true;
    }

    isInViewport() {
      const rect = this.root.getBoundingClientRect();
      const vh = window.innerHeight;
      const leadBefore = vh * 0.38;
      const leadAfter = vh * 0.22;
      return rect.bottom > -leadAfter && rect.top < vh + leadBefore;
    }

    updateMotionSettings() {
      const isMobile = window.innerWidth <= MOBILE_BREAKPOINT;
      this.pageScrollMultiplier = 0.28;
      this.lerp = 0.06;
      this.scrollLerp = isMobile ? 0.22 : 0.18;
      this.dragLerp = 0.18;
      this.snapLerp = 0.12;
      this.wheelMultiplier = isMobile ? 0.85 : 0.52;
      this.dragMultiplier = 3;
    }

    bindEvents() {
      window.addEventListener("wheel", this.onWheel, { passive: true });
      window.addEventListener("resize", this.onResize);

      this.boundMove = (e) => this.onDragMove(e);
      this.boundEnd = () => this.onDragEnd();

      this.root.addEventListener("mousedown", (e) => this.onDragStart(e));
      window.addEventListener("mousemove", this.boundMove);
      window.addEventListener("mouseup", this.boundEnd);
      this.root.addEventListener("touchstart", (e) => this.onDragStart(e), {
        passive: true,
      });
      this.root.addEventListener("touchend", () => this.onDragEnd());
      this.root.addEventListener("touchcancel", () => this.onDragEnd());
      this.bindSmoothScrollSync();
    }

    handleResize() {
      this.updateMotionSettings();
      this.lastPageScrollY = getPageScrollY();
      this.stripClones();
      this.originalItems = this.getOriginalItems();
      this.cloneItems();
      this.applySideMargins();
      this.calculateDimensions();
      if (this.usesMobilePageScrollSync()) {
        this.reanchorPageScroll();
      }
    }

    handleInfiniteScroll() {
      const originalWidth = this.originalWidth;
      const maxX = this.totalWidth - originalWidth;
      if (originalWidth <= 0) return;
      let baseShift = 0;
      while (this.scrollX < 0) {
        this.scrollX += originalWidth;
        this.smoothScrollX += originalWidth;
        baseShift += originalWidth;
      }
      while (this.scrollX > maxX) {
        this.scrollX -= originalWidth;
        this.smoothScrollX -= originalWidth;
        baseShift -= originalWidth;
      }
      if (baseShift !== 0 && this.pageScrollBaseX !== null) {
        this.pageScrollBaseX += baseShift;
      }
    }

    handleWheel(e) {
      if (isLightboxScrollLocked()) return;
      if (!this.isInViewport()) return;
      if (e.target.closest("button, input, textarea, select")) return;
      this.scrollX += e.deltaY * this.wheelMultiplier;
      this.handleInfiniteScroll();
    }

    syncScrollFromPage() {
      if (isLightboxScrollLocked()) return;
      if (this.isDragging || this.touchAxisLock === "x") return;
      this.ensurePageScrollSync();
      const scrollY = getPageScrollY();
      const mobile = this.usesMobilePageScrollSync();
      const absoluteMap = mobile && this._pageScrollSyncBound;

      if (absoluteMap) {
        this.ensurePageScrollAnchor();
        const dy = scrollY - this.pageScrollBaseY;
        this.scrollX = this.pageScrollBaseX + dy * this.pageScrollMultiplier;
        this.handleInfiniteScroll();
        this.smoothScrollX = this.scrollX;
        this.lastPageScrollY = scrollY;
        this.commitTrackTransform();
        return;
      }

      if (this.isInViewport()) {
        const deltaY = scrollY - this.lastPageScrollY;
        if (deltaY !== 0) {
          this.scrollX += deltaY * this.pageScrollMultiplier;
          this.handleInfiniteScroll();
          if (mobile) {
            this.smoothScrollX = this.scrollX;
            this.commitTrackTransform();
          }
        }
      }
      this.lastPageScrollY = scrollY;
    }

    enableTouchDrag() {
      if (this.touchDragListening) return;
      this.root.addEventListener("touchmove", this.onRootTouchMove, {
        passive: false,
      });
      this.touchDragListening = true;
    }

    disableTouchDrag() {
      if (!this.touchDragListening) return;
      this.root.removeEventListener("touchmove", this.onRootTouchMove);
      this.touchDragListening = false;
    }

    onDragStart(e) {
      if (isLightboxScrollLocked()) return;
      if (e.target.closest(".blog-infinite-gallery__zoom")) return;

      this.isSnapping = false;
      this.willSnapOnEnd = false;

      const touch = e.touches?.[0];
      if (touch) {
        this.pendingTouch = true;
        this.touchAxisLock = null;
        this.touchHadHorizontalLock = false;
        this.isDragging = false;
        this.touchStartX = touch.clientX;
        this.dragStartX = touch.clientX;
        this.touchStartY = touch.clientY;
        this.enableTouchDrag();
        return;
      }

      this.isDragging = true;
      this.willSnapOnEnd = true;
      this.dragStartX = e.clientX;
      this.root.classList.add("is-grabbing");
    }

    onDragMove(e) {
      const touch = e.touches?.[0];
      if (touch && this.pendingTouch) {
        const deltaX = touch.clientX - this.touchStartX;
        const deltaY = touch.clientY - this.touchStartY;
        if (!this.touchAxisLock) {
          if (Math.abs(deltaX) < 6 && Math.abs(deltaY) < 6) return;
          this.touchAxisLock =
            Math.abs(deltaX) > Math.abs(deltaY) ? "x" : "y";
          if (this.touchAxisLock === "x") {
            this.touchHadHorizontalLock = true;
          }
          if (this.touchAxisLock === "y") {
            this.pendingTouch = false;
            this.touchAxisLock = null;
            this.disableTouchDrag();
            return;
          }
          this.pendingTouch = false;
          this.isDragging = true;
          this.willSnapOnEnd = true;
          this.dragStartX = touch.clientX;
          this.root.classList.add("is-grabbing");
        }
      }

      if (!this.isDragging) return;
      const x = e.clientX ?? touch?.clientX;
      if (x == null) return;
      if (
        e.cancelable &&
        e.type === "touchmove" &&
        this.touchAxisLock === "x"
      ) {
        e.preventDefault();
      }
      const deltaX = x - this.dragStartX;
      this.dragStartX = x;
      this.scrollX -= deltaX * this.dragMultiplier;
      this.handleInfiniteScroll();
    }

    onDragEnd() {
      const shouldSnap = this.willSnapOnEnd;
      this.isDragging = false;
      this.pendingTouch = false;
      this.touchAxisLock = null;
      this.willSnapOnEnd = false;
      this.disableTouchDrag();
      if (
        this.usesMobilePageScrollSync() &&
        (shouldSnap || this.touchHadHorizontalLock)
      ) {
        this.reanchorPageScroll();
      }
      this.touchHadHorizontalLock = false;
      this.lastPageScrollY = getPageScrollY();
      this.root.classList.remove("is-grabbing");
      if (shouldSnap) this.snapToNearestImage();
    }

    animate(time = 0) {
      if (!this.lastFrameTime) this.lastFrameTime = time;
      const dt = Math.min(time - this.lastFrameTime, 50);
      this.lastFrameTime = time;

      const pageScrollDriven = this.isMobilePageScrollDrive();

      if (!isLightboxScrollLocked()) {
        this.syncScrollFromPage();
      }

      let motionLerp = this.lerp;
      if (this.isDragging) {
        motionLerp = this.dragLerp;
      } else if (this.isSnapping) {
        motionLerp = this.snapLerp;
      } else {
        motionLerp = this.scrollLerp;
      }
      if (!isLightboxScrollLocked() && !pageScrollDriven) {
        const needsLerp =
          !this.usesMobilePageScrollSync() ||
          this.isDragging ||
          this.isSnapping;
        if (needsLerp) {
          const lerpFactor = 1 - Math.exp(-motionLerp * 60 * (dt / 1000));
          this.smoothScrollX +=
            (this.scrollX - this.smoothScrollX) * lerpFactor;
        }
        this.commitTrackTransform();
      }
      if (this.isSnapping && Math.abs(this.scrollX - this.smoothScrollX) < 0.2) {
        this.smoothScrollX = this.scrollX;
        this.isSnapping = false;
      }
      this.rafId = requestAnimationFrame((t) => this.animate(t));
    }
  }

  function syncBlogGalleriesAfterPageScroll() {
    if (isLightboxScrollLocked()) return;
    document.querySelectorAll(".blog-infinite-gallery").forEach((root) => {
      const inst = root.__blogInfiniteGalleryInstance;
      if (
        inst?.usesMobilePageScrollSync() &&
        !inst.isDragging &&
        inst.touchAxisLock !== "x"
      ) {
        inst.syncScrollFromPage();
      }
    });
  }

  window.__blogInfiniteGalleryAfterPageScroll = syncBlogGalleriesAfterPageScroll;

  /** Webflow rich-text embeds may ship viewport/track without the root wrapper. */
  function collectBlogInfiniteGalleryRoots() {
    const roots = new Set();
    document.querySelectorAll(".blog-infinite-gallery").forEach((el) => {
      if (el.querySelector(".blog-infinite-gallery__track")) roots.add(el);
    });
    document.querySelectorAll(".blog-infinite-gallery__viewport").forEach((vp) => {
      const track = vp.querySelector(".blog-infinite-gallery__track");
      if (!track) return;
      let root = vp.closest(".blog-infinite-gallery");
      if (!root) {
        root = vp.parentElement;
        if (root) root.classList.add("blog-infinite-gallery");
      }
      if (root) roots.add(root);
    });
    return [...roots];
  }

  window.initAllBlogInfiniteGalleries = function initAllBlogInfiniteGalleries() {
    collectBlogInfiniteGalleryRoots().forEach((root) => {
      const existing = root.__blogInfiniteGalleryInstance;
      if (existing) existing.destroy();
      new BlogInfiniteGallery(root);
    });
  };

  /** Webflow often strips <video> from rich-text embeds; hydrate from data-page-url. */
  const BLOG_NATIVE_VIDEO_POSTERS = {
    "https://cdn.prod.website-files.com/6978cf5d8e122e23793db0cd/6b2d4b863451c7b81ce6f35d_dada-ghibli-r90.mp4":
      "https://cdn.prod.website-files.com/6978cf5d8e122e23793db0d1/69871699354f14ebbb025a79_ghibli_90_new_11_0006_converted.avif",
  };

  window.initBlogNativeVideoFigures = function initBlogNativeVideoFigures() {
    document.querySelectorAll(".blog-native-video[data-page-url]").forEach((fig) => {
      const mount = fig.querySelector(":scope > div");
      if (!mount || mount.querySelector("video")) return;
      const src = fig.getAttribute("data-page-url");
      if (!src) return;
      const poster =
        fig.getAttribute("data-poster") ||
        BLOG_NATIVE_VIDEO_POSTERS[src] ||
        "";
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.preload = "metadata";
      if (poster) video.poster = poster;
      video.title =
        fig.getAttribute("data-video-title") ||
        "Roasting coffee on the Ghibli R90 — Coffee-Tech Engineering";
      const source = document.createElement("source");
      source.src = src;
      source.type = "video/mp4";
      video.appendChild(source);
      mount.appendChild(video);
      fig.style.removeProperty("padding-bottom");
      fig.style.height = "auto";
    });
  };

  function boot() {
    window.initBlogNativeVideoFigures();
    window.initAllBlogInfiniteGalleries();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();