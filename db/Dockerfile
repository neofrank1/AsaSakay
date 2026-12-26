FROM node:26-bookworm-slim

# Prisma CLI uses the system OpenSSL version to select its schema engine.
RUN apt-get -o Acquire::Retries=3 update \
    && apt-get -o Acquire::Retries=3 install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
