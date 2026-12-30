#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "============================================"
echo "  IT-EMS - TechNova Solutions Pvt. Ltd."
echo "============================================"
echo "Starting Node API (:5000), Python Service (:8000), and Flask Frontend (:3000)..."
npm run dev
