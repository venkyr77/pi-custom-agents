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
        packages.default = pkgs.buildNpmPackage {
          checkPhase = ''
            runHook preCheck
            npm run lint
            npm run check
            npm test
            runHook postCheck
          '';
          doCheck = true;
          CI = "true";
          installPhase = ''
            runHook preInstall
            cp -r dist $out
            runHook postInstall
          '';
          nodejs = pkgs.nodejs_24;
          npmDepsFetcherVersion = 2;
          npmDepsHash = "sha256-hp6jiOSOxVTXI0dkwK1kxzpph76rXHp/a+tZtNabk2E=";
          pname = "pi-custom-agents";
          src = ./.;
          version = "0.1.0";
        };
      };

    };
}
