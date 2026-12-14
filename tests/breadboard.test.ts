import { describe, expect, it } from 'vitest';
import { parseHole, stripKey } from '../src/board/breadboard';
import { Bench, settle } from './helpers';

describe('breadboard strips', () => {
  it('joins a–e in one column, and f–j separately', () => {
    expect(stripKey('b1.a5')).toBe(stripKey('b1.e5'));
    expect(stripKey('b1.f5')).toBe(stripKey('b1.j5'));
    expect(stripKey('b1.e5')).not.toBe(stripKey('b1.f5'));
    expect(stripKey('b1.a5')).not.toBe(stripKey('b1.a6'));
  });

  it('runs each rail the full length of the board', () => {
    expect(stripKey('b1.T+1')).toBe(stripKey('b1.T+50'));
    expect(stripKey('b1.T+1')).not.toBe(stripKey('b1.T-1'));
    expect(stripKey('b1.B-3')).not.toBe(stripKey('b2.B-3'));
  });

  it('treats unknown ids as free nodes and rejects out-of-range holes', () => {
    expect(parseHole('clk1.out')).toEqual({ kind: 'free', id: 'clk1.out' });
    expect(parseHole('b1.a64').kind).toBe('free');
    expect(parseHole('b1.T+51').kind).toBe('free');
  });

  it('carries a value through a strip, a wire and a rail', () => {
    const sim = new Bench().toggle('s', 'b1.a3', true).wire('b1.c3', 'b1.B+7').wire('b1.B+40', 'b1.j20').sim();
    settle(sim);
    expect(sim.holeValue('b1.e3')).toBe('1');
    expect(sim.holeValue('b1.B+1')).toBe('1');
    expect(sim.holeValue('b1.f20')).toBe('1');
    expect(sim.holeValue('b1.e20')).toBe('Z'); // across the channel: not connected
  });
});
