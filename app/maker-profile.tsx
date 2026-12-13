'use client';

import { useEffect, useRef, useState } from "react";

export function MakerProfile() {
  const profileRef = useRef<HTMLDivElement>(null);
  const touchPress = useRef(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isIgniting, setIsIgniting] = useState(false);

  useEffect(() => {
    if (!isIgniting) return;
    const timer = window.setTimeout(() => {
      setIsIgniting(false);
      setIsOpen(true);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isIgniting]);

  useEffect(() => {
    function closeOnOutside(event: PointerEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsIgniting(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        setIsIgniting(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <div className="maker-profile" ref={profileRef} data-igniting={isIgniting || undefined}>
      <input
        className="maker-toggle"
        id="maker-profile-toggle"
        type="checkbox"
        checked={isOpen}
        onChange={(event) => setIsOpen(event.currentTarget.checked)}
        aria-expanded={isOpen}
        aria-label="Show Prakhar's profile links"
        aria-controls="maker-profile-preview"
      />
      <label className="maker-credit" htmlFor="maker-profile-toggle"
        onPointerDown={event => { touchPress.current = event.pointerType === "touch"; }}
        onPointerCancel={() => { touchPress.current = false; }}
        onClick={event => {
          const pointerType = "pointerType" in event.nativeEvent ? event.nativeEvent.pointerType : undefined;
          const touch = touchPress.current || pointerType === "touch" ||
            (!pointerType && event.detail > 0 && window.matchMedia("(any-pointer: coarse)").matches);
          touchPress.current = false;
          if (!touch || isOpen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          event.preventDefault();
          setIsIgniting(value => !value);
        }}>
        <span className="maker-spark" aria-hidden="true">✳</span>
        <span>Made by <strong>prakharmsd</strong></span>
        <span className="maker-arrow" aria-hidden="true">↗</span>
      </label>
      <span className="maker-ignition" aria-hidden="true">
        <span className="maker-ignition-ring" />
        <span className="maker-ignition-core" />
      </span>
      <div className="maker-preview" id="maker-profile-preview" role="group" aria-label="Prakhar's profiles">
        <span className="maker-hud-overlay" aria-hidden="true" />
        <p>Connect with the maker</p>
        <a href="https://github.com/prakharmsd" target="_blank" rel="noreferrer">
          <span className="maker-link-icon" aria-hidden="true">GH</span>
          <span><strong>GitHub</strong><small>@prakharmsd</small></span>
          <span aria-hidden="true">↗</span>
        </a>
        <a href="https://www.linkedin.com/in/kumar-prakhar-391856202/" target="_blank" rel="noreferrer">
          <span className="maker-link-icon linkedin-icon" aria-hidden="true">in</span>
          <span><strong>LinkedIn</strong><small>Kumar Prakhar</small></span>
          <span aria-hidden="true">↗</span>
        </a>
      </div>
    </div>
  );
}
