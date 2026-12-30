@echo off
echo ============================================
echo   IT-EMS - TechNova Solutions Pvt. Ltd.
echo ============================================
echo Starting Node API (:5000), Python Service (:8000), and Flask Frontend (:3000)...
cd /d "%~dp0"
npm run dev
