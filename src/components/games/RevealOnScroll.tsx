"use client";

import { useEffect } from "react";

/** Лише те, що ще під екраном: видиме одразу й сторінка без скриптів нічого не ховають. */
export function RevealOnScroll() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        (target as HTMLElement).dataset.reveal = "shown";
        observer.unobserve(target);
      }
    }, { rootMargin: "0px 0px -80px 0px" });

    for (const element of document.querySelectorAll<HTMLElement>(".landing-reveal")) {
      if (element.getBoundingClientRect().top < window.innerHeight) continue;
      element.dataset.reveal = "waiting";
      observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);

  return null;
}
