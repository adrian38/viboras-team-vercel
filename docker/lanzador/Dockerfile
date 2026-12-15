# psql y curl: la imagen de `backup` trae el primero y no el segundo.
FROM postgres:17
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
