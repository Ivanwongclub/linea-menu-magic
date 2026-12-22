"""Optional one-shot outbox drain for a trusted scheduler. No message bodies in logs."""
from email.message import EmailMessage
from os import environ as env
import json
import smtplib
import ssl
import subprocess
import sys

CLAIM = """
with next_event as (
 select event_id from public.sales_notifications
 where delivered is null and due<=now() and attempts<8
 order by due,event_id for update skip locked limit 1
), lease as (
 update public.sales_notifications n set attempts=attempts+1,due=now()+interval '10 minutes'
 from next_event where next_event.event_id=n.event_id returning n.*
)
select json_build_object('id',l.event_id,'attempt',l.attempts,'sales',l.audience='sales',
 'ref','WC-'||c.ref,'email',u.email)
from lease l join public.sales_events e on l.event_id=e.id
join public.sales_cases c on e.case_id=c.id
left join auth.users u on u.id=c.buyer and u.email_confirmed_at is not null
"""


def query(sql):
    return subprocess.run(['psql', '-XAtq', '-w', '-v', 'ON_ERROR_STOP=1'],
                          input=sql, text=True, capture_output=True, check=True).stdout.strip()


def send(item):
    recipient = env['SALES_TO'] if item['sales'] else item['email']
    if not recipient:
        raise ValueError("Verified recipient missing")
    msg = EmailMessage()
    msg['From'], msg['To'] = env['SALES_FROM'], recipient
    msg['Subject'] = 'WIN-CYC enquiry update ' + item['ref']
    path = '/admin/enquiries' if item['sales'] else '/designer-studio/enquiries'
    msg.set_content('Sign in to view the latest update.\n' +
                    env['SALES_ORIGIN'].rstrip('/') + path + '?ref=' + item['ref'])
    host = env['SALES_SMTP_HOST']
    with smtplib.SMTP(host, int(env.get('SALES_SMTP_PORT', '587')), timeout=15) as smtp:
        if host != '127.0.0.1':
            smtp.starttls(context=ssl.create_default_context())
        if env.get('SALES_SMTP_USER'):
            smtp.login(env['SALES_SMTP_USER'], env['SALES_SMTP_PASSWORD'])
        smtp.send_message(msg)


def main():
    for key in ('PGDATABASE', 'SALES_TO', 'SALES_FROM', 'SALES_ORIGIN', 'SALES_SMTP_HOST'):
        if not env.get(key):
            sys.exit('Missing setting ' + key)
    if not env['SALES_ORIGIN'].startswith('https://'):
        sys.exit('HTTPS origin required')
    failures = 0
    for _ in range(50):
        raw = query(CLAIM)
        if not raw:
            break
        item = json.loads(raw)
        try:
            send(item)
            update = "delivered=now(),last_error=null"
        except (ValueError, OSError, smtplib.SMTPException):
            update = "last_error='Delivery failed',due=now()+interval '1 minute' * power(2,attempts)"
            failures += 1
        query(f"update public.sales_notifications set {update} "
              f"where event_id={int(item['id'])} and attempts={int(item['attempt'])} and delivered is null")
    return int(failures > 0)


if __name__ == '__main__':
    sys.exit(main())
