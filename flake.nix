{
  inputs.nixpkgs.url = "https://channels.nixos.org/nixpkgs-unstable/nixexprs.tar.zst";
  inputs.flick.url = "github:flick-lang/flick";
  inputs.flick.inputs.nixpkgs.follows = "nixpkgs";

  outputs =
    { self, ... }@inputs:

    let
      # .node-version must hold a bare major (e.g. 24); nixpkgs only ships nodejs_<major>
      nodeMajor = inputs.nixpkgs.lib.trim (builtins.readFile ./.node-version);

      supportedSystems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];

      forEachSupportedSystem =
        f:
        inputs.nixpkgs.lib.genAttrs supportedSystems (
          system:
          let
            pkgs = import inputs.nixpkgs {
              inherit system;
              overlays = [ inputs.flick.overlays.default ];
            };
          in
          f pkgs
        );
    in
    {
      ociImages = forEachSupportedSystem (pkgs: {
        sandbox = pkgs.callPackage ./sandbox-image.nix { };
      });

      devShells = forEachSupportedSystem (pkgs: {
        default = pkgs.mkShellNoCC {
          packages = with pkgs; [
            pkgs."nodejs_${nodeMajor}"
            pnpm
            vtsls
            astro-language-server
          ];
        };
      });
    };
}
