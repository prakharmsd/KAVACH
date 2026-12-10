'use client';

import { useEffect, useRef, useState } from "react";

export function MakerProfile() {
  const profileRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    function closeOnOutside(event: PointerEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <div className="maker-profile" ref={profileRef}>
      <input
        className="maker-toggle"
        id="maker-profile-toggle"
        type="checkbox"
        checked={isOpen}
        onChange={(event) => setIsOpen(event.currentTarget.checked)}
        onFocus={() => setIsOpen(true)}
        aria-expanded={isOpen}
        aria-label="Show Prakhar's profile links"
        aria-controls="maker-profile-preview"
      />
      <label className="maker-credit" htmlFor="maker-profile-toggle">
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
