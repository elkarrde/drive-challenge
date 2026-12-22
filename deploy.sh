#!/usr/bin/env bash
# Publish the game to https://iso3200.net/drive-challenge/ with isonet-deploy, the
# uploader all the iso3200 projects share (settings: deploy.toml).
#
#   ./deploy.sh            upload, and compare with the live site
#   ./deploy.sh --dry-run  show what would change, upload nothing
#
# The records database and admin config in api/data/ (server only) are never touched.
cd "$(dirname "$0")" && exec isonet-deploy "$@"
