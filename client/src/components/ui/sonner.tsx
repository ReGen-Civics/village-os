import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      // Above the phone's bottom tab bar, and above the save banner while it shows; each is 0 where it is not drawn.
      offset={{ bottom: "calc(max(var(--tabbar-h, 0px), var(--save-bar-top, 0px)) + 24px)" }}
      mobileOffset={{ bottom: "calc(max(var(--tabbar-h, 0px), var(--save-bar-top, 0px)) + 8px)" }}
      {...props}
    />
  );
};

export { Toaster };
