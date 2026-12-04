import { Check } from "lucide-react";

const defaultSteps = [
  "Learner Details",
  "Sibling History",
  "Parent/Guardian",
  "Documents",
];

interface StepIndicatorProps {
  currentStep: number;
  steps?: string[];
}

const StepIndicator = ({ currentStep, steps = defaultSteps }: StepIndicatorProps) => {
  return (
    <div className="flex items-center justify-center gap-2 md:gap-4 py-6">
      {steps.map((label, i) => {
        const stepNum = i + 1;
        const isActive = stepNum === currentStep;
        const isCompleted = stepNum < currentStep;

        return (
          <div key={i} className="flex items-center gap-2 md:gap-4">
            <div className="flex flex-col items-center gap-1">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                  isCompleted
                    ? "step-indicator-completed"
                    : isActive
                    ? "step-indicator-active shadow-md"
                    : "step-indicator-inactive"
                }`}
              >
                {isCompleted ? <Check className="w-4 h-4" /> : stepNum}
              </div>
              <span className={`text-xs hidden md:block ${isActive ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                {label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div className={`w-8 md:w-16 h-0.5 ${stepNum < currentStep ? "bg-secondary" : "bg-border"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
};

export default StepIndicator;
