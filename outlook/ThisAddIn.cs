using System;
using System.Runtime.InteropServices;
using Office = Microsoft.Office.Core;

[assembly: ComVisible(false)]
[assembly: System.Reflection.AssemblyVersion("0.1.0.0")]

namespace MimeDeck
{
    [Microsoft.VisualStudio.Tools.Applications.Runtime.StartupObject(0)]
    [System.Security.Permissions.PermissionSet(System.Security.Permissions.SecurityAction.Demand, Name = "FullTrust")]
    public sealed class ThisAddIn : Microsoft.Office.Tools.AddInBase
    {
        public ThisAddIn(Microsoft.Office.Tools.Outlook.Factory factory, IServiceProvider provider)
            : base(factory, provider, "AddIn", "ThisAddIn") { }

        protected override void FinishInitialization() { OnStartup(); }
        protected override void InitializeDataBindings() { }
        protected override Office.IRibbonExtensibility CreateRibbonExtensibilityObject()
        {
            return new AuditRibbon();
        }
    }

    [ComVisible(true), ClassInterface(ClassInterfaceType.AutoDispatch)]
    public sealed class AuditRibbon : Office.IRibbonExtensibility
    {
        public string GetCustomUI(string ribbonID)
        {
            if (ribbonID != "Microsoft.Outlook.Explorer") return null;
            return @"<customUI xmlns='http://schemas.microsoft.com/office/2009/07/customui'>
              <ribbon><tabs><tab idMso='TabMail'>
              <group id='MimeDeckTools' label='MimeDeck'>
              <button id='MimeDeckAudit' size='large' label='S/MIME' imageMso='FilePermission' onAction='ShowAudit'/>
              </group></tab></tabs></ribbon></customUI>";
        }

        public void ShowAudit(Office.IRibbonControl control)
        {
            using (var dialog = new AuditDialog()) dialog.ShowDialog();
        }
    }
}
