#!/usr/bin/env bash
# Deploy the hosted MCP server (hosted/template.yaml) to AWS: tests, bundle, package, deploy.
# Needs AWS credentials in the environment and the AWS CLI (no SAM CLI needed).
#   MCP_STACK_NAME   CloudFormation stack (default mcp-openwebninja)
#   MCP_DOMAIN       custom domain (default mcp.openwebninja.com)
#   MCP_DEPLOY_BUCKET S3 bucket for the code artifact (default: the account's SAM-managed bucket)
set -euo pipefail
cd "$(dirname "$0")/.."

STACK="${MCP_STACK_NAME:-mcp-openwebninja}"
DOMAIN="${MCP_DOMAIN:-mcp.openwebninja.com}"
ZONE_NAME="${DOMAIN#*.}"
REGION="${AWS_DEFAULT_REGION:-us-east-1}"

BUCKET="${MCP_DEPLOY_BUCKET:-$(aws s3api list-buckets --query "Buckets[?starts_with(Name, 'aws-sam-cli-managed-default-samclisourcebucket-')].Name | [0]" --output text)}"
ZONE_ID="$(aws route53 list-hosted-zones-by-name --dns-name "$ZONE_NAME" \
  --query "HostedZones[?Name=='${ZONE_NAME}.' && Config.PrivateZone==\`false\`].Id | [0]" --output text)"
ZONE_ID="${ZONE_ID##*/}"
if [[ -z "$BUCKET" || "$BUCKET" == "None" || -z "$ZONE_ID" || "$ZONE_ID" == "None" ]]; then
  echo "deploy-hosted: could not resolve the artifact bucket or the hosted zone of $ZONE_NAME" >&2
  exit 1
fi

npm run test:http
npm run bundle:lambda

aws cloudformation package --region "$REGION" --template-file hosted/template.yaml \
  --s3-bucket "$BUCKET" --s3-prefix "$STACK" --output-template-file dist-lambda.packaged.yaml >/dev/null
aws cloudformation deploy --region "$REGION" --template-file dist-lambda.packaged.yaml --stack-name "$STACK" \
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset \
  --parameter-overrides "DomainName=$DOMAIN" "HostedZoneId=$ZONE_ID"
aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" \
  --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output text
