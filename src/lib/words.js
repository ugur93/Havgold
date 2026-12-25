import { E } from './store';
export const KN = { transfer: 'From or to my own wallet', income: 'Staking, interest or mining', free: 'Airdrop or bonus', gift: 'Gift', spend: 'Used to pay', lost: 'Lost for good' };
export const WHY = { in: 'Arrived without explanation', out: 'Left without explanation', short: 'Sold more than was bought', price: 'No price for that day', gift: "Needs the giver's cost", origin: 'From your own wallet, but its purchase is missing', adj: 'Balance correction without history', share: 'Change in shares without a sale' };
export const verb = t => t.isFee ? 'Fee' : { buy: 'Bought', sell: 'Sold', in: { income: 'Reward', free: 'Bonus', gift: 'Gift received', transfer: 'Moved in' }[t.kind] || 'Received', out: { spend: 'Paid with', gift: 'Gave away', lost: 'Lost', transfer: 'Moved out' }[t.kind] || 'Sent', div: 'Dividend', tax: 'Tax on dividend' }[t.type];
export const when = (t, n = 16) => E.oslo(E.ms(t)).slice(0, t.time ? n : 10);
