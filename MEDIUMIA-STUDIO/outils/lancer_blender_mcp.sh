#!/bin/bash
# Lance Blender (Mac) pour une session MCP locale : pas de vérification de mise à jour de l'add-on.
export BLENDERMCP_NO_UPDATE_CHECK=1
export DISABLE_TELEMETRY=true
exec /Applications/Blender.app/Contents/MacOS/Blender "$@"
