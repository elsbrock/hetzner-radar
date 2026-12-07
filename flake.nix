# `nix develop`: Node 24 in an FHS environment, so the prebuilt binaries npm
# installs (workerd, esbuild, Playwright's browser) run on NixOS too.
{
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
        fhs = pkgs.buildFHSEnv {
          name = "server-radar";
          targetPkgs = pkgs: [ pkgs.nodejs_24 ];
        };
      in
      {
        devShells.default = fhs.env;
      }
    );
}
