{
  pkgs,
  ...
}:
{
  languages.javascript = {
    enable = true;
    bun.enable = true;
    nodejs.enable = true;
  };

  languages.typescript.enable = true;

  packages = with pkgs; [
    prisma_7
    prisma-engines_7
    openssl
    postgresql
  ];

  env = {
    # From https://wiki.nixos.org/wiki/Prisma, omitted PKG_CONFIG_PATH in favour of the above openssl package
    PRISMA_SCHEMA_ENGINE_BINARY = "${pkgs.prisma-engines_7}/bin/schema-engine";
    PRISMA_QUERY_ENGINE_BINARY = "${pkgs.prisma-engines_7}/bin/query-engine";
    PRISMA_QUERY_ENGINE_LIBRARY = "${pkgs.prisma-engines_7}/lib/libquery_engine.node";
    PRISMA_FMT_BINARY = "${pkgs.prisma-engines_7}/bin/prisma-fmt";
  };

  enterShell = ''
    echo "Prisma dev environment ready!"
    echo "$(prisma version)"
  '';
}
