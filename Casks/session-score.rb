cask "session-score" do
  version "0.2.0-beta.2"
  sha256 "9362bbd86605db1886683a5bfb48c914ed276c493e3cca04ce616f73d93cad82"

  url "https://github.com/OmTheLast/Session-Score/releases/download/v#{version}/Session-Score-macOS-arm64.zip",
      verified: "github.com/OmTheLast/Session-Score/"
  name "Session Score"
  desc "Turn local coding agent activity into music"
  homepage "https://ompatnaik.com/projects/session-score/"

  depends_on arch: :arm64
  depends_on macos: ">= :ventura"

  app "Session Score.app"

  caveats <<~EOS
    Apple has not notarized this beta. If macOS blocks the first launch and you
    trust the download, use System Settings > Privacy & Security > Open Anyway.
    Open Session Score and turn on Link all Codex to hear your next session.
  EOS
end
