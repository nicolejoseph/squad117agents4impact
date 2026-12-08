#!/usr/bin/env bash
set -euo pipefail

# Deploy NYC Right-to-Counsel Stabilization Navigator to Google Cloud Run
# Builds from source via Cloud Build using Dockerfile and .gcloudignore.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

SERVICE_NAME="${SERVICE_NAME:-rtc-stabilization-navigator}"
REGION="${REGION:-us-central1}"
PROJECT_ID="${PROJECT_ID:-}"
AGENT_BACKEND_URL="${AGENT_BACKEND_URL:-}"
CLEAR_AGENT_URL="false"

usage() {
  cat <<'EOF'
Usage: ./deploy.sh [options]

Options:
  --project <PROJECT_ID>          GCP Project ID (defaults to $PROJECT_ID or active gcloud project)
  --region <REGION>               Cloud Run region (defaults to $REGION or us-central1)
  --service <SERVICE_NAME>        Cloud Run service name (defaults to rtc-stabilization-navigator)
  --agent-backend-url <URL>       Optional live ADK Agent base URL (sets AGENT_BACKEND_URL env var)
  --clear-agent-url               Remove AGENT_BACKEND_URL env var (revert to DEMO_WEB_SERVICE mode)
  -h, --help                      Show this help message

Environment variables:
  PROJECT_ID, REGION, SERVICE_NAME, AGENT_BACKEND_URL

Examples:
  ./deploy.sh --project my-gcp-project --region us-central1
  AGENT_BACKEND_URL="https://my-adk-agent.run.app" ./deploy.sh --project my-gcp-project
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project)
      [[ $# -ge 2 ]] || { echo "Error: --project requires a value." >&2; exit 1; }
      PROJECT_ID="$2"
      shift 2
      ;;
    --project=*)
      PROJECT_ID="${1#*=}"
      shift
      ;;
    --region)
      [[ $# -ge 2 ]] || { echo "Error: --region requires a value." >&2; exit 1; }
      REGION="$2"
      shift 2
      ;;
    --region=*)
      REGION="${1#*=}"
      shift
      ;;
    --service)
      [[ $# -ge 2 ]] || { echo "Error: --service requires a value." >&2; exit 1; }
      SERVICE_NAME="$2"
      shift 2
      ;;
    --service=*)
      SERVICE_NAME="${1#*=}"
      shift
      ;;
    --agent-backend-url)
      [[ $# -ge 2 ]] || { echo "Error: --agent-backend-url requires a value." >&2; exit 1; }
      AGENT_BACKEND_URL="$2"
      shift 2
      ;;
    --agent-backend-url=*)
      AGENT_BACKEND_URL="${1#*=}"
      shift
      ;;
    --clear-agent-url)
      CLEAR_AGENT_URL="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if ! command -v gcloud >/dev/null 2>&1; then
  echo "Error: gcloud CLI is not installed or not in PATH." >&2
  exit 1
fi

if [[ -z "${PROJECT_ID}" ]]; then
  PROJECT_ID="$(gcloud config get project 2>/dev/null || true)"
fi

if [[ -z "${PROJECT_ID}" || "${PROJECT_ID}" == "(unset)" ]]; then
  echo "Error: GCP project ID not set. Pass --project <PROJECT_ID> or export PROJECT_ID." >&2
  exit 1
fi

if [[ "${CLEAR_AGENT_URL}" == "true" && -n "${AGENT_BACKEND_URL}" ]]; then
  echo "Error: Cannot combine --clear-agent-url with AGENT_BACKEND_URL / --agent-backend-url." >&2
  exit 1
fi

if [[ -n "${AGENT_BACKEND_URL}" && ! "${AGENT_BACKEND_URL}" =~ ^https?:// ]]; then
  echo "Error: AGENT_BACKEND_URL must start with http:// or https:// (got: ${AGENT_BACKEND_URL})." >&2
  exit 1
fi

DEPLOY_ARGS=(
  run deploy "${SERVICE_NAME}"
  --source .
  --region="${REGION}"
  --project="${PROJECT_ID}"
  --port=8080
  --ingress=all
  --no-invoker-iam-check
  --quiet
)

if [[ "${CLEAR_AGENT_URL}" == "true" ]]; then
  DEPLOY_ARGS+=(--remove-env-vars=AGENT_BACKEND_URL)
elif [[ -n "${AGENT_BACKEND_URL}" ]]; then
  DEPLOY_ARGS+=(--update-env-vars="AGENT_BACKEND_URL=${AGENT_BACKEND_URL}")
fi

echo "Deploying ${SERVICE_NAME} to Cloud Run..."
echo "  Project: ${PROJECT_ID}"
echo "  Region:  ${REGION}"
if [[ "${CLEAR_AGENT_URL}" == "true" ]]; then
  echo "  Mode:    DEMO_WEB_SERVICE (clearing AGENT_BACKEND_URL)"
elif [[ -n "${AGENT_BACKEND_URL}" ]]; then
  echo "  Mode:    LIVE_ADK_AGENT_PROXY (${AGENT_BACKEND_URL})"
else
  echo "  Mode:    Default (DEMO_WEB_SERVICE unless AGENT_BACKEND_URL is already set on service)"
fi

cd "${SCRIPT_DIR}"
gcloud "${DEPLOY_ARGS[@]}"

SERVICE_URL="$(gcloud run services describe "${SERVICE_NAME}" \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --format="value(status.url)")"

echo ""
echo "Deployment complete!"
echo "  Service URL:  ${SERVICE_URL}"
echo "  Health Check: ${SERVICE_URL}/api/health"
echo "  API Contract: ${SERVICE_URL}/api/contract"
