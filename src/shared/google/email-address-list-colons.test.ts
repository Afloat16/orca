import { expect, it } from 'vitest'
import { mailboxAddresses } from './email-address-list'

it('keeps colons inside quoted local parts and domain literals', () => {
  expect(mailboxAddresses('Team: "east:ops"@example.test, ops@[IPv6:2001:db8::1];')).toEqual([
    '"east:ops"@example.test',
    'ops@[ipv6:2001:db8::1]'
  ])
})
