export function MakerProfile() {
  return (
    <div className="maker-profile">
      <input
        className="maker-toggle"
        id="maker-profile-toggle"
        type="checkbox"
        aria-label="Show Prakhar's profile links"
        aria-controls="maker-profile-preview"
      />
      <label className="maker-credit" htmlFor="maker-profile-toggle">
        <span className="maker-spark" aria-hidden="true">✳</span>
        <span>Made by <strong>prakharmsd</strong></span>
        <span className="maker-arrow" aria-hidden="true">↗</span>
      </label>
      <div className="maker-preview" id="maker-profile-preview" role="group" aria-label="Prakhar's profiles">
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
