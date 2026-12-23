using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using Outlook = Microsoft.Office.Interop.Outlook;

namespace MimeDeck
{
    internal static class OutlookBridge
    {
        const string Tag = "http://schemas.microsoft.com/mapi/proptag/0x3A701102";

        static List<byte[]> Values(Outlook.ContactItem contact)
        {
            try { return ((Array)contact.PropertyAccessor.GetProperty(Tag)).Cast<byte[]>().ToList(); }
            catch (COMException e) when (e.ErrorCode == unchecked((int)0x8004010F)) { return new List<byte[]>(); }
        }

        public static bool Append(Outlook.NameSpace session, string email, byte[] der)
        {
            var folder = session.GetDefaultFolder(Outlook.OlDefaultFolders.olFolderContacts);
            Outlook.ContactItem target = null;
            foreach (object item in folder.Items)
            {
                var contact = item as Outlook.ContactItem;
                if (contact == null) continue;
                if (!new[] { contact.Email1Address, contact.Email2Address, contact.Email3Address }
                    .Any(address => string.Equals(address, email, StringComparison.OrdinalIgnoreCase))) continue;
                if (target != null) throw new InvalidOperationException();
                target = contact;
            }
            if (target == null || !target.Saved) throw new InvalidOperationException();
            var values = Values(target);
            if (values.Any(v => v.SequenceEqual(der))) return false;
            values.Add(der);
            target.PropertyAccessor.SetProperty(Tag, values.Cast<object>().ToArray());
            target.Save();
            var saved = Values((Outlook.ContactItem)session.GetItemFromID(target.EntryID, folder.StoreID));
            if (!values.All(v => saved.Any(s => s.SequenceEqual(v)))) throw new InvalidOperationException();
            return true;
        }

        public static string[] Addresses(Outlook.MailItem mail)
        {
            var result = new List<string>();
            foreach (Outlook.Recipient recipient in mail.Recipients)
            {
                string address = null;
                try
                {
                    if (recipient.Resolved)
                    {
                        var entry = recipient.AddressEntry;
                        if (entry.Type == "SMTP") address = entry.Address;
                        else if (entry.Type == "EX") address = entry.GetExchangeUser()?.PrimarySmtpAddress;
                    }
                }
                catch (COMException) { }
                result.Add(address ?? recipient.Name.Replace("@", " [at] "));
            }
            return result.ToArray();
        }
    }
}
