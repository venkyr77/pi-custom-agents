{
  inputs = {
    flake-parts.url = "github:hercules-ci/flake-parts";
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    treefmt = {
      inputs = {
        flake-parts.follows = "flake-parts";
        nixpkgs.follows = "nixpkgs";
        treefmt-nix.follows = "treefmt-nix";
      };
      url = "github:venkyr77/treefmt";
    };
    treefmt-nix = {
      inputs.nixpkgs.follows = "nixpkgs";
      url = "github:numtide/treefmt-nix";
    };
  };

  outputs =
    { flake-parts, ... }@inputs:
    flake-parts.lib.mkFlake { inherit inputs; } {
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];

      imports = [
        inputs.flake-parts.flakeModules.modules
        inputs.treefmt.modules.flake.default
      ];

      perSystem = { pkgs, ... }: {
        packages.default = pkgs.stdenv.mkDerivation (finalAttrs: {
          buildPhase = ''
            runHook preBuild
            pnpm build
            runHook postBuild
          '';
          checkPhase = ''
            runHook preCheck
            pnpm lint
            pnpm check
            pnpm test
            runHook postCheck
          '';
          doCheck = true;
          CI = "true";
          installPhase = ''
            runHook preInstall
            cp -r dist $out
            runHook postInstall
          '';
          nativeBuildInputs = [
            pkgs.nodejs_24
            pkgs.pnpm
            pkgs.pnpmConfigHook
          ];
          pname = "pi-custom-agents";
          pnpmDeps = pkgs.fetchPnpmDeps {
            fetcherVersion = 4;
            hash = "sha256-06gdmnBvn/Kk31UHJpdF3lgGZXPf3RMEn4DuNp9gbZI=";
            inherit (finalAttrs) pname src version;
          };
          src = ./.;
          version = "0.1.0";
        });
      };

    };
}
